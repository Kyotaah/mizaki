import type { Env } from "../types.ts";
import { type Budget, remaining, spend } from "./budget.ts";
import { fetchInventoryPage, getRobloxProfile } from "./roblox.ts";
import { isRecord } from "./validation.ts";

/**
 * The Roblox showcase: what a profile shows about a linked Roblox account beyond who it is.
 *
 *   official  Roblox's own badges (Administrator and so on). The Verified tick is separate.
 *   games     Game badges the account has earned: a total and the most recent ones.
 *   lastGame  The game of the most recently earned badge. Roblox does not share which game
 *             someone played last, so this is the closest honest signal.
 *
 * Roblox answers some of these questions on endpoints that change without notice, so every
 * part is read on its own and `null` means "Roblox did not tell us". A refresh never throws
 * away something we already knew just because one part failed (see mergeShowcase).
 *
 * The same shape is read by the app in src/lib/showcase.ts. Change them together.
 */

export const SHOWCASE_VERSION = 2;

/** Open Cloud returns 100 per page, so this reads up to 1,000 badges. */
export const SHOWCASE_PAGES = 10;
/** How many recent game badges are kept. */
export const RECENT_LIMIT = 20;
/** Calls kept back for the two thumbnail lookups and the final save. */
const RESERVED_CALLS = 3;

const PUBLIC_TIMEOUT_MS = 8_000;

export type OfficialBadge = {
  id: number;
  name: string;
  description: string;
  imageUrl: string | null;
};

export type GameBadge = {
  id: number;
  name: string | null;
  description: string | null;
  iconUrl: string | null;
  awardedAt: string | null;
  universeId: number | null;
  gameName: string | null;
  placeId: number | null;
  gameIconUrl: string | null;
  /** Roblox's raw badge win-rate percentage; MIZAKI does not infer a named rarity tier from it. */
  winRatePercentage: number | null;
};

export type GameBadges = {
  /** Badges the account has. A lower bound when `complete` is false. */
  total: number;
  /** False when the account has more badges than were read. */
  complete: boolean;
  /** Newest first. Only meaningful as "recent" when `complete` is true. */
  recent: GameBadge[];
};

export type LastGame = {
  universeId: number;
  placeId: number | null;
  name: string | null;
  iconUrl: string | null;
  badgeName: string | null;
  awardedAt: string;
};

export type Showcase = {
  version: typeof SHOWCASE_VERSION;
  created: string | null;
  verified: boolean | null;
  official: OfficialBadge[] | null;
  games: GameBadges | null;
  lastGame: LastGame | null;
};

// ---------------------------------------------------------------------------
// Small readers. Everything from Roblox is treated as untrusted text.
// ---------------------------------------------------------------------------

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

function positiveInt(value: unknown): number | null {
  const number = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number > 0 ? number : null;
}

function isoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** Only Roblox's own image hosts are kept, so a stored link can never point somewhere else. */
export function safeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const ours = host.endsWith(".rbxcdn.com") || host === "rbxcdn.com" || host.endsWith(".roblox.com");
    return url.protocol === "https:" && ours ? url.toString() : null;
  } catch {
    return null;
  }
}

/** One public Roblox request. Any failure becomes null, so one part can fail alone. */
async function getJson(url: string, budget?: Budget): Promise<unknown> {
  try {
    spend(budget);
    const response = await fetch(url, { signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS) });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    console.warn("[showcase] request failed:", url.split("?")[0], error instanceof Error ? error.message : error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Roblox's own badges
// ---------------------------------------------------------------------------

export function parseOfficialBadges(raw: unknown): OfficialBadge[] | null {
  const list = Array.isArray(raw) ? raw : isRecord(raw) && Array.isArray(raw.data) ? raw.data : null;
  if (!list) return null;

  const badges: OfficialBadge[] = [];
  for (const entry of list.slice(0, 24)) {
    if (!isRecord(entry)) continue;
    const name = cleanText(entry.name, 80);
    if (!name) continue;
    badges.push({
      id: positiveInt(entry.id) ?? badges.length + 1,
      name,
      description: cleanText(entry.description, 300) ?? "",
      imageUrl: safeImageUrl(entry.imageUrl),
    });
  }
  return badges;
}

async function readOfficialBadges(userId: number, budget?: Budget): Promise<OfficialBadge[] | null> {
  const raw = await getJson(`https://accountinformation.roblox.com/v1/users/${userId}/roblox-badges`, budget);
  return raw === null ? null : parseOfficialBadges(raw);
}

// ---------------------------------------------------------------------------
// Game badges (Open Cloud inventory)
// ---------------------------------------------------------------------------

export type InventoryBadge = { badgeId: number; awardedAt: string | null };

/** Reads one inventory item. The badge id and date are read defensively, since the shape is Roblox's to change. */
export function parseInventoryBadge(raw: unknown): InventoryBadge | null {
  if (!isRecord(raw)) return null;
  const details = isRecord(raw.badgeDetails) ? raw.badgeDetails : null;
  const badgeId = positiveInt(details?.badgeId ?? raw.badgeId);
  if (!badgeId) return null;
  return { badgeId, awardedAt: isoDate(raw.addTime) };
}

/** Newest first. Badges without a date keep their original order, after the dated ones. */
export function sortNewest(items: InventoryBadge[]): InventoryBadge[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const left = a.item.awardedAt ? Date.parse(a.item.awardedAt) : null;
      const right = b.item.awardedAt ? Date.parse(b.item.awardedAt) : null;
      if (left !== null && right !== null && left !== right) return right - left;
      if (left !== null && right === null) return -1;
      if (left === null && right !== null) return 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

export type InventoryRead = { total: number; complete: boolean; items: InventoryBadge[] };

export async function readBadgeInventory(
  userId: number,
  apiKey: string,
  budget?: Budget,
  maxPages = SHOWCASE_PAGES
): Promise<InventoryRead> {
  const items: InventoryBadge[] = [];
  let total = 0;
  let pageToken: string | null = null;
  let pages = 0;
  let complete = true;

  do {
    if (pages >= maxPages) {
      complete = false;
      break;
    }

    const params = new URLSearchParams({ filter: "badges=true", maxPageSize: "100" });
    if (pageToken) params.set("pageToken", pageToken);

    let response: Response;
    try {
      response = await fetchInventoryPage(
        `https://apis.roblox.com/cloud/v2/users/${userId}/inventory-items?${params.toString()}`,
        apiKey,
        budget
      );
    } catch (error) {
      // Nothing read yet means nothing to show. Part way through, keep what we have.
      if (pages === 0) throw error;
      complete = false;
      break;
    }

    if (!response.ok) {
      if (pages === 0) throw new Error(`Roblox inventory answered ${response.status}.`);
      complete = false;
      break;
    }

    const page = (await response.json()) as { inventoryItems?: unknown[]; nextPageToken?: string | null };
    const entries = Array.isArray(page.inventoryItems) ? page.inventoryItems : [];

    total += entries.length;
    for (const entry of entries) {
      const badge = parseInventoryBadge(entry);
      if (badge) items.push(badge);
    }

    pageToken = page.nextPageToken || null;
    pages += 1;

    if (entries.length === 0) break;
  } while (pageToken);

  return { total, complete, items };
}

// ---------------------------------------------------------------------------
// Badge and game details
// ---------------------------------------------------------------------------

type BadgeDetail = Pick<GameBadge, "name" | "description" | "universeId" | "gameName" | "placeId" | "winRatePercentage">;

export function parseBadgeDetail(raw: unknown): BadgeDetail | null {
  if (!isRecord(raw)) return null;
  const universe = isRecord(raw.awardingUniverse) ? raw.awardingUniverse : null;
  const statistics = isRecord(raw.statistics) ? raw.statistics : null;
  const rawWinRate = typeof statistics?.winRatePercentage === "string" && statistics.winRatePercentage.trim()
    ? Number(statistics.winRatePercentage)
    : statistics?.winRatePercentage;
  const winRatePercentage = typeof rawWinRate === "number" && Number.isFinite(rawWinRate) && rawWinRate >= 0 && rawWinRate <= 100
    ? rawWinRate
    : null;
  const name = cleanText(raw.displayName, 100) ?? cleanText(raw.name, 100);
  if (!name) return null;
  return {
    name,
    description: cleanText(raw.displayDescription, 300) ?? cleanText(raw.description, 300),
    universeId: positiveInt(universe?.id),
    gameName: cleanText(universe?.name, 100),
    placeId: positiveInt(universe?.rootPlaceId),
    winRatePercentage,
  };
}

async function readBadgeDetail(badgeId: number, budget?: Budget): Promise<BadgeDetail | null> {
  return parseBadgeDetail(await getJson(`https://badges.roblox.com/v1/badges/${badgeId}`, budget));
}

/** Icon links for a batch of badges or games, by id. Missing or still-processing icons are left out. */
export async function readIcons(kind: "badges" | "games", ids: number[], budget?: Budget): Promise<Map<number, string>> {
  const icons = new Map<number, string>();
  if (ids.length === 0) return icons;

  const query = kind === "badges" ? "badgeIds" : "universeIds";
  const size = kind === "badges" ? "150x150" : "256x256";
  const raw = await getJson(
    `https://thumbnails.roblox.com/v1/${kind}/icons?${query}=${ids.join(",")}&size=${size}&format=Png&isCircular=false`,
    budget
  );

  const list = isRecord(raw) && Array.isArray(raw.data) ? raw.data : [];
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    const id = positiveInt(entry.targetId);
    const url = safeImageUrl(entry.imageUrl);
    if (id && url && (entry.state === undefined || entry.state === "Completed")) icons.set(id, url);
  }
  return icons;
}

// ---------------------------------------------------------------------------
// Putting it together
// ---------------------------------------------------------------------------

function emptyBadge(id: number): GameBadge {
  return {
    id,
    name: null,
    description: null,
    iconUrl: null,
    awardedAt: null,
    universeId: null,
    gameName: null,
    placeId: null,
    gameIconUrl: null,
    winRatePercentage: null,
  };
}

async function buildGames(
  inventory: InventoryRead,
  previous: Showcase | null,
  budget: Budget
): Promise<{ games: GameBadges; lastGame: LastGame | null }> {
  const known = new Map((previous?.games?.recent ?? []).map((badge) => [badge.id, badge]));
  const newest = sortNewest(inventory.items).slice(0, RECENT_LIMIT);

  // Badge names and games never change, so only badges we have not seen before are looked up.
  const recent: GameBadge[] = newest.map((item) => ({
    ...emptyBadge(item.badgeId),
    ...(known.get(item.badgeId) ?? {}),
    awardedAt: item.awardedAt,
  }));

  const missing = recent.filter((badge) => !badge.name);
  const room = Math.max(0, remaining(budget) - RESERVED_CALLS);
  const details = await Promise.all(missing.slice(0, room).map((badge) => readBadgeDetail(badge.id, budget)));
  missing.slice(0, room).forEach((badge, index) => {
    const detail = details[index];
    if (detail) Object.assign(badge, detail);
  });

  const noIcon = recent.filter((badge) => !badge.iconUrl).map((badge) => badge.id);
  const icons = await readIcons("badges", noIcon, budget);
  for (const badge of recent) badge.iconUrl = badge.iconUrl ?? icons.get(badge.id) ?? null;

  // One batched thumbnail request supplies folder artwork for every game represented in this selection.
  const gameIds = [...new Set(recent
    .filter((badge) => badge.universeId && !badge.gameIconUrl)
    .map((badge) => badge.universeId as number))].slice(0, 100);
  const gameIcons = await readIcons("games", gameIds, budget);
  for (const badge of recent) {
    if (badge.universeId) badge.gameIconUrl = badge.gameIconUrl ?? gameIcons.get(badge.universeId) ?? null;
  }

  // "Last game" is only claimed when every badge was read and the newest one has a date and a game.
  let lastGame: LastGame | null = null;
  const latest = recent[0];

  if (inventory.complete && latest?.awardedAt && latest.universeId) {
    const carried = previous?.lastGame?.universeId === latest.universeId ? previous.lastGame.iconUrl : null;
    lastGame = {
      universeId: latest.universeId,
      placeId: latest.placeId,
      name: latest.gameName,
      iconUrl: latest.gameIconUrl ?? carried ?? null,
      badgeName: latest.name,
      awardedAt: latest.awardedAt,
    };
  }

  return { games: { total: inventory.total, complete: inventory.complete, recent }, lastGame };
}

export async function buildShowcase(
  env: Env,
  robloxUserId: number,
  previous: Showcase | null,
  budget: Budget
): Promise<Showcase> {
  const [profileResult, officialResult, inventoryResult] = await Promise.allSettled([
    getRobloxProfile(robloxUserId, budget),
    readOfficialBadges(robloxUserId, budget),
    env.ROBLOX_API_KEY
      ? readBadgeInventory(robloxUserId, env.ROBLOX_API_KEY, budget)
      : Promise.reject(new Error("ROBLOX_API_KEY is missing from Worker secrets.")),
  ]);

  if (inventoryResult.status === "rejected") {
    console.warn("[showcase] game badges unavailable:", inventoryResult.reason instanceof Error ? inventoryResult.reason.message : inventoryResult.reason);
  }

  const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
  const official = officialResult.status === "fulfilled" ? officialResult.value : null;

  let games: GameBadges | null = null;
  let lastGame: LastGame | null = null;

  if (inventoryResult.status === "fulfilled") {
    try {
      ({ games, lastGame } = await buildGames(inventoryResult.value, previous, budget));
    } catch (error) {
      console.warn("[showcase] could not finish game badges:", error instanceof Error ? error.message : error);
    }
  }

  return {
    version: SHOWCASE_VERSION,
    created: isoDate(profile?.created),
    verified: profile ? profile.hasVerifiedBadge === true : null,
    official,
    games,
    lastGame,
  };
}

/** True when Roblox answered none of the three questions, so there is nothing worth saving. */
export function isEmptyShowcase(showcase: Showcase): boolean {
  return showcase.verified === null && showcase.official === null && showcase.games === null;
}

/** A refresh fills in what Roblox answered and keeps what it did not. */
export function mergeShowcase(previous: Showcase | null, next: Showcase): Showcase {
  if (!previous || previous.version !== next.version) return next;
  return {
    version: next.version,
    created: next.created ?? previous.created,
    verified: next.verified ?? previous.verified,
    official: next.official ?? previous.official,
    games: next.games ?? previous.games,
    lastGame: next.games ? next.lastGame : previous.lastGame,
  };
}

/** Reads a saved showcase back, ignoring anything that is not the shape this code writes. */
export function readSavedShowcase(raw: unknown): Showcase | null {
  if (!isRecord(raw) || raw.version !== SHOWCASE_VERSION) return null;
  return raw as unknown as Showcase;
}
