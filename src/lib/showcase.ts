import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

/**
 * The Roblox showcase: Roblox's own badges, game badges and the last game for a linked member.
 *
 * Roblox is slow and strict about how often it can be asked, so the Worker asks it, saves the answer
 * in the database, and the app only ever reads the saved copy. Opening a profile never waits on
 * Roblox. A copy that has gone stale is refreshed quietly in the background.
 *
 * These types mirror worker/lib/showcase.ts. Change them together.
 */

export type OfficialBadge = { id: number; name: string; description: string; imageUrl: string | null };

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

export type LastGame = {
  universeId: number;
  placeId: number | null;
  name: string | null;
  iconUrl: string | null;
  badgeName: string | null;
  awardedAt: string;
};

export type Showcase = {
  version: 2;
  created: string | null;
  verified: boolean | null;
  official: OfficialBadge[] | null;
  games: { total: number; complete: boolean; recent: GameBadge[] } | null;
  lastGame: LastGame | null;
};

export type BadgeScanProgress = {
  complete: boolean;
  inventoryComplete: boolean;
  detailsComplete: boolean;
  scannedCount: number;
};

type BadgeCollectionRow = {
  badge_id: number;
  awarded_at: string | null;
  name: string | null;
  description: string | null;
  icon_url: string | null;
  universe_id: number | null;
  game_name: string | null;
  place_id: number | null;
  game_icon_url: string | null;
  win_rate_percentage: number | null;
};

function mapBadgeRow(row: BadgeCollectionRow): GameBadge {
  return {
    id: Number(row.badge_id),
    name: row.name,
    description: row.description,
    iconUrl: row.icon_url,
    awardedAt: row.awarded_at,
    universeId: row.universe_id === null ? null : Number(row.universe_id),
    gameName: row.game_name,
    placeId: row.place_id === null ? null : Number(row.place_id),
    gameIconUrl: row.game_icon_url,
    winRatePercentage: row.win_rate_percentage === null ? null : Number(row.win_rate_percentage),
  };
}

export type BadgeCollectionSnapshot = {
  badges: GameBadge[];
  scan: BadgeScanProgress | null;
};

/**
 * Streams the saved collection in small pages. The first page is emitted immediately so the
 * gallery can paint while older pages continue loading in the background.
 */
export async function readBadgeCollection(
  userId: string,
  onPage?: (snapshot: BadgeCollectionSnapshot) => void
): Promise<BadgeCollectionSnapshot> {
  if (!supabase) return { badges: [], scan: null };

  const badges: GameBadge[] = [];
  let scan: BadgeScanProgress | null = null;
  try {
    const { data: scanData, error: scanError } = await supabase
      .from("roblox_badge_scans")
      .select("inventory_complete,details_complete,scanned_count")
      .eq("user_id", userId)
      .maybeSingle();

    scan = !scanError && scanData
      ? {
          inventoryComplete: scanData.inventory_complete === true,
          detailsComplete: scanData.details_complete === true,
          complete: scanData.inventory_complete === true && scanData.details_complete === true,
          scannedCount: Number(scanData.scanned_count) || 0,
        }
      : null;

    const pageSize = 100;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("roblox_game_badges")
        .select("badge_id,awarded_at,name,description,icon_url,universe_id,game_name,place_id,game_icon_url,win_rate_percentage")
        .eq("user_id", userId)
        .in("detail_status", ["ready", "unavailable"])
        .order("awarded_at", { ascending: false, nullsFirst: false })
        .order("badge_id", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        if (offset === 0) return { badges: [], scan };
        break;
      }

      const rows = (data ?? []) as unknown as BadgeCollectionRow[];
      badges.push(...rows.map(mapBadgeRow));
      onPage?.({ badges: [...badges], scan });
      if (rows.length < pageSize) break;
    }

    return { badges, scan };
  } catch {
    return { badges, scan };
  }
}

/** Runs one bounded scan batch. Repeated calls resume from the saved Roblox page cursor. */
export async function requestBadgeScan(): Promise<{
  complete: boolean;
  inventoryComplete: boolean;
  detailsComplete: boolean;
  scannedCount: number;
  processedBadges: GameBadge[];
}> {
  if (!supabase) throw new Error("Sign in to scan Roblox badges.");
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to scan Roblox badges.");

  const response = await fetch("/api/roblox/badges/scan", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    complete?: boolean;
    inventoryComplete?: boolean;
    detailsComplete?: boolean;
    scannedCount?: number;
    processedBadges?: GameBadge[];
  };
  if (!response.ok) throw new Error(body.error || "Roblox badge scan could not continue.");
  return {
    complete: body.complete === true,
    inventoryComplete: body.inventoryComplete === true,
    detailsComplete: body.detailsComplete === true,
    scannedCount: Number(body.scannedCount) || 0,
    processedBadges: Array.isArray(body.processedBadges) ? body.processedBadges : [],
  };
}

/** A saved copy older than this is refreshed when someone opens the profile. */
export const STALE_MS = 6 * 60 * 60 * 1000;

type Saved = { showcase: Showcase | null; fetchedAt: string | null };

/** Reads the saved copy. A missing table (the database update was not run yet) is the same as no copy. */
export async function readShowcase(userId: string): Promise<Saved> {
  if (!supabase) return { showcase: null, fetchedAt: null };

  try {
    const { data, error } = await supabase
      .from("roblox_showcase")
      .select("data, fetched_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !data) return { showcase: null, fetchedAt: null };

    const row = data as { data: Showcase | null; fetched_at: string };
    const compatible = row.data?.version === 2;
    return { showcase: compatible ? row.data : null, fetchedAt: compatible ? row.fetched_at : null };
  } catch {
    return { showcase: null, fetchedAt: null };
  }
}

export type RefreshResult = {
  refreshed: boolean;
  fetchedAt: string | null;
  retryAfterSeconds: number;
  showcase: Showcase | null;
};

/** Asks the Worker to refresh a member's showcase. Needs a signed-in member. */
export async function requestShowcaseRefresh(userId: string): Promise<RefreshResult> {
  if (!supabase) throw new Error("Sign in to refresh Roblox badges.");

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to refresh Roblox badges.");

  const response = await fetch("/api/roblox/showcase/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ userId }),
  });

  const body = (await response.json().catch(() => ({}))) as Partial<RefreshResult> & { error?: string };
  if (!response.ok) throw new Error(body.error || "Roblox badges could not be refreshed.");

  return {
    refreshed: body.refreshed === true,
    fetchedAt: body.fetchedAt ?? null,
    retryAfterSeconds: body.retryAfterSeconds ?? 0,
    showcase: body.showcase ?? null,
  };
}

export type ShowcaseState = {
  showcase: Showcase | null;
  fetchedAt: string | null;
  gameBadges: GameBadge[];
  badgeScan: BadgeScanProgress | null;
  scanningBadges: boolean;
  canScanBadges: boolean;
  badgeScanError: string | null;
  scanBadges: () => Promise<void>;
  /** True until the first read finishes. */
  loading: boolean;
  /** True while the Worker is asking Roblox. */
  refreshing: boolean;
  refresh: () => Promise<RefreshResult>;
};

/**
 * Loads a member's saved showcase, and refreshes it in the background when it is missing or stale
 * and the viewer is signed in. Pass `robloxUserId` so a relink starts a fresh read.
 */
export function useShowcase(userId: string | undefined, robloxUserId: number | null | undefined): ShowcaseState {
  const [saved, setSaved] = useState<Saved>({ showcase: null, fetchedAt: null });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [gameBadges, setGameBadges] = useState<GameBadge[]>([]);
  const [badgeScan, setBadgeScan] = useState<BadgeScanProgress | null>(null);
  const [scanningBadges, setScanningBadges] = useState(false);
  const [canScanBadges, setCanScanBadges] = useState(false);
  const [badgeScanError, setBadgeScanError] = useState<string | null>(null);
  const scanBusy = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const scanBadges = useCallback(async (batches = 8) => {
    if (!userId || scanBusy.current) return;
    scanBusy.current = true;
    setScanningBadges(true);
    setBadgeScanError(null);
    let previousScannedCount: number | null = null;
    try {
      for (let index = 0; index < batches; index += 1) {
        const result = await requestBadgeScan();
        if (!alive.current) return;
        setBadgeScan({
          complete: result.complete,
          inventoryComplete: result.inventoryComplete,
          detailsComplete: result.detailsComplete,
          scannedCount: result.scannedCount,
        });
        if (result.processedBadges.length > 0) {
          setGameBadges((current) => {
            const byId = new Map(current.map((badge) => [badge.id, badge]));
            for (const badge of result.processedBadges) byId.set(badge.id, badge);
            return [...byId.values()].sort((a, b) => {
              const left = a.awardedAt ? Date.parse(a.awardedAt) : 0;
              const right = b.awardedAt ? Date.parse(b.awardedAt) : 0;
              return right - left;
            });
          });
        }
        if (result.complete) break;

        // Stop rather than spin forever if Roblox or the saved cursor stops making progress.
        if (
          previousScannedCount !== null &&
          result.scannedCount <= previousScannedCount &&
          result.processedBadges.length === 0
        ) {
          throw new Error("Roblox hasn't returned any new badge progress. The scan is paused safely; reopen your profile to try again.");
        }
        previousScannedCount = result.scannedCount;

        // A small pause spaces out Worker requests while the scan runs automatically.
        if (index + 1 < batches) {
          await new Promise((resolve) => window.setTimeout(resolve, 350));
        }
      }
    } catch (error) {
      if (alive.current) setBadgeScanError(error instanceof Error ? error.message : "Roblox badge scan could not continue.");
    } finally {
      scanBusy.current = false;
      if (alive.current) setScanningBadges(false);
    }
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) throw new Error("No profile to refresh.");
    setRefreshing(true);
    try {
      const result = await requestShowcaseRefresh(userId);
      if (alive.current && result.showcase) setSaved({ showcase: result.showcase, fetchedAt: result.fetchedAt });
      return result;
    } finally {
      if (alive.current) setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId || !robloxUserId) {
      setSaved({ showcase: null, fetchedAt: null });
      setGameBadges([]);
      setBadgeScan(null);
      setCanScanBadges(false);
      setBadgeScanError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    // Load the saved profile summary independently from the badge pages.
    const copyPromise = readShowcase(userId).then(async (copy) => {
      if (cancelled) return copy;
      setSaved(copy);
      setLoading(false);

      const age = copy.fetchedAt ? Date.now() - Date.parse(copy.fetchedAt) : Infinity;
      if (age >= STALE_MS) {
        // Quietly top it up. Do not delay the cached profile while Roblox is being queried.
        void requestShowcaseRefresh(userId)
          .then((result) => {
            if (!cancelled && result.showcase) setSaved({ showcase: result.showcase, fetchedAt: result.fetchedAt });
          })
          .catch(() => {
            /* The saved copy, if any, stays on screen. */
          });
      }
      return copy;
    });

    // The first page is displayed as soon as it arrives; later pages stream in behind it.
    const collectionPromise = readBadgeCollection(userId, (snapshot) => {
      if (cancelled) return;
      setGameBadges(snapshot.badges);
      setBadgeScan(snapshot.scan);
      setLoading(false);
    });

    Promise.all([copyPromise, collectionPromise]).then(async ([, collection]) => {
      if (cancelled) return;
      setGameBadges(collection.badges);
      setBadgeScan(collection.scan);

      // Only the linked profile owner can start/resume a scan. Visitors read the public saved copy.
      const { data: { session } } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (cancelled) return;
      const ownsProfile = session?.user.id === userId;
      setCanScanBadges(ownsProfile);
      if (ownsProfile && !collection.scan?.complete) {
        // Keep requesting bounded Worker batches automatically until the saved scan is complete.
        // The server persists its cursor, so leaving the page never loses completed work.
        void scanBadges(Number.POSITIVE_INFINITY);
      }
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userId, robloxUserId, scanBadges]);

  return { showcase: saved.showcase, fetchedAt: saved.fetchedAt, gameBadges, badgeScan, scanningBadges, canScanBadges, badgeScanError, scanBadges: () => scanBadges(8), loading, refreshing, refresh };
}

const stamp = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function formatDay(iso: string | null | undefined): string {
  const time = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(time) ? stamp.format(time) : "";
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  const time = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
