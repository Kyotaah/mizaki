import { HttpError, type Env } from "../types.ts";
import { newBudget, remaining, spend } from "../lib/budget.ts";
import { fetchInventoryPage } from "../lib/roblox.ts";
import { json, jsonError } from "../lib/http.ts";
import {
  parseBadgeDetail,
  parseInventoryBadge,
  readIcons,
  type GameBadge,
} from "../lib/showcase.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";

const INVENTORY_PAGES_PER_RUN = 4;
const DETAIL_BATCH_SIZE = 24;
const PUBLIC_TIMEOUT_MS = 8_000;
const RESCAN_AFTER_MS = 24 * 60 * 60 * 1000;

type ScanRow = {
  user_id: string;
  roblox_user_id: number;
  next_page_token: string | null;
  inventory_complete: boolean;
  scanned_count: number;
  details_complete: boolean;
  completed_at: string | null;
  updated_at: string;
};

type BadgeRow = {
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
  detail_status: "pending" | "ready" | "unavailable";
};

function asGameBadge(row: BadgeRow): GameBadge {
  return {
    id: row.badge_id,
    name: row.name,
    description: row.description,
    iconUrl: row.icon_url,
    awardedAt: row.awarded_at,
    universeId: row.universe_id,
    gameName: row.game_name,
    placeId: row.place_id,
    gameIconUrl: row.game_icon_url,
    winRatePercentage: row.win_rate_percentage,
  };
}

function isScanRow(value: unknown): value is ScanRow {
  return Boolean(
    value &&
    typeof value === "object" &&
    "user_id" in value &&
    "roblox_user_id" in value &&
    "inventory_complete" in value
  );
}

async function readScan(env: Env, userId: string, budget: ReturnType<typeof newBudget>) {
  const response = await supabaseRequest(
    env,
    `roblox_badge_scans?select=user_id,roblox_user_id,next_page_token,inventory_complete,scanned_count,details_complete,completed_at,updated_at&user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!response.ok) throw new HttpError(500, "Could not read Roblox badge scan progress.");
  const rows = (await response.json()) as unknown[];
  return isScanRow(rows[0]) ? rows[0] : null;
}

async function writeScan(
  env: Env,
  row: ScanRow,
  budget: ReturnType<typeof newBudget>
): Promise<void> {
  const response = await supabaseRequest(
    env,
    "roblox_badge_scans?on_conflict=user_id",
    "POST",
    row,
    "resolution=merge-duplicates,return=minimal",
    budget
  );
  if (!response.ok) {
    const details = await response.text();
    console.error("[roblox-badges] scan progress save failed:", response.status, details.slice(0, 300));
    throw new HttpError(500, "Could not save Roblox badge scan progress.");
  }
}

async function deleteOldAccountBadges(env: Env, userId: string, budget: ReturnType<typeof newBudget>) {
  const response = await supabaseRequest(
    env,
    `roblox_game_badges?user_id=eq.${encodeURIComponent(userId)}`,
    "DELETE",
    undefined,
    "return=minimal",
    budget
  );
  if (!response.ok) throw new HttpError(500, "Could not reset the previous Roblox badge collection.");
}

/**
 * POST /api/roblox/badges/scan
 *
 * Reads a bounded number of Open Cloud inventory pages and enriches a bounded set of badge
 * records. The cursor and every badge are persisted independently, so a later request resumes
 * exactly where the previous request stopped.
 */
export async function scanRobloxBadges(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);
  if (!memberId) return jsonError("Please sign in to MIZAKI first.", 401);
  if (!env.ROBLOX_API_KEY) return jsonError("Roblox badge scanning is not configured yet.", 503);

  const profileResponse = await supabaseRequest(
    env,
    `profiles?select=roblox_user_id&id=eq.${encodeURIComponent(memberId)}&limit=1`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!profileResponse.ok) throw new HttpError(500, "Could not load your linked Roblox account.");
  const profiles = (await profileResponse.json()) as { roblox_user_id: number | null }[];
  const robloxUserId = Number(profiles[0]?.roblox_user_id);
  if (!Number.isSafeInteger(robloxUserId) || robloxUserId <= 0) {
    return jsonError("Link a Roblox account before scanning its badges.", 404);
  }

  let scan = await readScan(env, memberId, budget);
  const linkedAccountChanged = scan && Number(scan.roblox_user_id) !== robloxUserId;
  const completedScanIsStale = scan?.inventory_complete && scan.completed_at &&
    Date.now() - Date.parse(scan.completed_at) >= RESCAN_AFTER_MS;

  if (!scan || linkedAccountChanged || completedScanIsStale) {
    if (linkedAccountChanged) await deleteOldAccountBadges(env, memberId, budget);
    scan = {
      user_id: memberId,
      roblox_user_id: robloxUserId,
      next_page_token: null,
      inventory_complete: false,
      scanned_count: 0,
      details_complete: false,
      completed_at: null,
      updated_at: new Date().toISOString(),
    };
  }

  if (scan.inventory_complete && scan.details_complete) {
    return json({
      complete: true,
      inventoryComplete: true,
      detailsComplete: true,
      scannedCount: scan.scanned_count,
      processedBadges: [],
    });
  }

  const inventoryRows: { user_id: string; roblox_user_id: number; badge_id: number; awarded_at: string | null; detail_status: "pending" }[] = [];
  let nextPageToken = scan.next_page_token;
  let inventoryComplete = scan.inventory_complete;
  let scannedCount = Number(scan.scanned_count) || 0;
  let pagesRead = 0;

  while (!inventoryComplete && pagesRead < INVENTORY_PAGES_PER_RUN && remaining(budget) > 22) {
    const params = new URLSearchParams({ filter: "badges=true", maxPageSize: "100" });
    if (nextPageToken) params.set("pageToken", nextPageToken);

    const response = await fetchInventoryPage(
      `https://apis.roblox.com/cloud/v2/users/${robloxUserId}/inventory-items?${params.toString()}`,
      env.ROBLOX_API_KEY,
      budget
    );
    if (!response.ok) {
      throw new HttpError(response.status === 403 ? 403 : 502, "Roblox could not provide this player's badge inventory. Check inventory visibility and the Open Cloud API key permissions.");
    }

    const page = (await response.json()) as { inventoryItems?: unknown[]; nextPageToken?: string | null };
    const entries = Array.isArray(page.inventoryItems) ? page.inventoryItems : [];
    const token = typeof page.nextPageToken === "string" && page.nextPageToken ? page.nextPageToken : null;

    for (const entry of entries) {
      const parsed = parseInventoryBadge(entry);
      if (parsed) {
        inventoryRows.push({
          user_id: memberId,
          roblox_user_id: robloxUserId,
          badge_id: parsed.badgeId,
          awarded_at: parsed.awardedAt,
          detail_status: "pending",
        });
      }
    }

    scannedCount += entries.length;
    pagesRead += 1;
    nextPageToken = token;

    // Roblox documents that an empty page can still carry a nextPageToken after an exact page-size match.
    if (entries.length === 0 || !token) inventoryComplete = true;
  }

  if (inventoryRows.length > 0) {
    const uniqueInventoryRows = [...new Map(inventoryRows.map((row) => [row.badge_id, row])).values()];
    const ids = uniqueInventoryRows.map((row) => row.badge_id);
    const existingResponse = await supabaseRequest(
      env,
      `roblox_game_badges?select=badge_id&user_id=eq.${encodeURIComponent(memberId)}&roblox_user_id=eq.${robloxUserId}&badge_id=in.(${ids.join(",")})`,
      "GET",
      undefined,
      undefined,
      budget
    );
    if (!existingResponse.ok) throw new HttpError(500, "Could not check the saved Roblox badge collection.");
    const existing = new Set(((await existingResponse.json()) as { badge_id: number }[]).map((row) => Number(row.badge_id)));
    const newRows = uniqueInventoryRows.filter((row) => !existing.has(row.badge_id));
    if (newRows.length > 0) {
      const insert = await supabaseRequest(
        env,
        "roblox_game_badges?on_conflict=user_id,roblox_user_id,badge_id",
        "POST",
        newRows,
        "resolution=ignore-duplicates,return=minimal",
        budget
      );
      if (!insert.ok) throw new HttpError(500, "Could not save the newly found Roblox badges.");
    }
  }

  const pendingResponse = await supabaseRequest(
    env,
    `roblox_game_badges?select=badge_id,awarded_at&user_id=eq.${encodeURIComponent(memberId)}&roblox_user_id=eq.${robloxUserId}&detail_status=eq.pending&order=badge_id.asc&limit=${DETAIL_BATCH_SIZE}`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!pendingResponse.ok) throw new HttpError(500, "Could not load badges waiting for details.");
  const pending = (await pendingResponse.json()) as { badge_id: number; awarded_at: string | null }[];

  // Leave room for thumbnail lookups, the pending check, and the scan-state write.
  const detailRows = pending.slice(0, Math.max(0, Math.min(DETAIL_BATCH_SIZE, remaining(budget) - 6)));
  const details = await Promise.all(detailRows.map(async (row) => {
    try {
      spend(budget);
      const response = await fetch(`https://badges.roblox.com/v1/badges/${row.badge_id}`, {
        signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
      });
      if (!response.ok) return { row, detail: null };
      return { row, detail: parseBadgeDetail(await response.json()) };
    } catch {
      return { row, detail: null };
    }
  }));

  const badgeIds = details.map(({ row }) => row.badge_id);
  const badgeIcons = await readIcons("badges", badgeIds, budget);
  const universeIds = [...new Set(details.map(({ detail }) => detail?.universeId).filter((id): id is number => Boolean(id)))];
  const gameIcons = await readIcons("games", universeIds, budget);

  const processedRows = details.map(({ row, detail }) => ({
    user_id: memberId,
    roblox_user_id: robloxUserId,
    badge_id: row.badge_id,
    awarded_at: row.awarded_at,
    name: detail?.name ?? null,
    description: detail?.description ?? null,
    icon_url: badgeIcons.get(row.badge_id) ?? null,
    universe_id: detail?.universeId ?? null,
    game_name: detail?.gameName ?? null,
    place_id: detail?.placeId ?? null,
    game_icon_url: detail?.universeId ? gameIcons.get(detail.universeId) ?? null : null,
    win_rate_percentage: detail?.winRatePercentage ?? null,
    detail_status: detail ? "ready" as const : "unavailable" as const,
  }));

  if (processedRows.length > 0) {
    const saveDetails = await supabaseRequest(
      env,
      "roblox_game_badges?on_conflict=user_id,roblox_user_id,badge_id",
      "POST",
      processedRows,
      "resolution=merge-duplicates,return=minimal",
      budget
    );
    if (!saveDetails.ok) throw new HttpError(500, "Could not save Roblox badge details.");
  }

  const pendingCheck = await supabaseRequest(
    env,
    `roblox_game_badges?select=badge_id&user_id=eq.${encodeURIComponent(memberId)}&roblox_user_id=eq.${robloxUserId}&detail_status=eq.pending&limit=1`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!pendingCheck.ok) throw new HttpError(500, "Could not verify Roblox badge scan progress.");
  const hasPendingDetails = ((await pendingCheck.json()) as unknown[]).length > 0;
  const detailsComplete = inventoryComplete && !hasPendingDetails;
  const completedAt = detailsComplete ? new Date().toISOString() : null;

  const savedScan: ScanRow = {
    user_id: memberId,
    roblox_user_id: robloxUserId,
    next_page_token: nextPageToken,
    inventory_complete: inventoryComplete,
    scanned_count: scannedCount,
    details_complete: detailsComplete,
    completed_at: completedAt,
    updated_at: new Date().toISOString(),
  };
  await writeScan(env, savedScan, budget);

  return json({
    complete: detailsComplete,
    inventoryComplete,
    detailsComplete,
    scannedCount,
    processedBadges: processedRows.map((row) => asGameBadge({
      badge_id: row.badge_id,
      awarded_at: row.awarded_at,
      name: row.name,
      description: row.description,
      icon_url: row.icon_url,
      universe_id: row.universe_id,
      game_name: row.game_name,
      place_id: row.place_id,
      game_icon_url: row.game_icon_url,
      win_rate_percentage: row.win_rate_percentage,
      detail_status: row.detail_status,
    })),
  });
}
