import { HttpError, type Env, type MilestoneDefinition, type RobloxUser } from "../types.ts";
import { type Budget, BudgetExceededError, spend } from "./budget.ts";
import { supabaseRequest } from "./supabase.ts";

const PUBLIC_TIMEOUT_MS = 8_000;
const INVENTORY_TIMEOUT_MS = 15_000;

/** Roblox returns at most 100 items per page. */
export const MAX_INVENTORY_PAGES = 30;

export async function findRobloxUser(username: string, budget?: Budget): Promise<RobloxUser | null> {
  spend(budget);

  const lookup = await fetch("https://users.roblox.com/v1/usernames/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: false }),
    signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
  });

  if (!lookup.ok) throw new HttpError(502, "Roblox is temporarily unavailable. Please try again.");

  const data = (await lookup.json()) as { data?: RobloxUser[] };
  return data.data?.[0] || null;
}

export async function getRobloxProfile(id: number, budget?: Budget) {
  spend(budget);

  const response = await fetch(`https://users.roblox.com/v1/users/${id}`, {
    signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
  });

  if (!response.ok) throw new HttpError(502, "Roblox profile is unavailable right now.");

  return (await response.json()) as {
    description?: string;
    created?: string;
    isBanned?: boolean;
    hasVerifiedBadge?: boolean;
  };
}

export async function fetchInventoryPage(url: string, apiKey: string, budget?: Budget): Promise<Response> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    spend(budget);

    try {
      const response = await fetch(url, {
        headers: { "x-api-key": apiKey },
        signal: AbortSignal.timeout(INVENTORY_TIMEOUT_MS),
      });

      if (
        response.ok ||
        (response.status < 500 && response.status !== 429) ||
        attempt === maxAttempts
      ) {
        return response;
      }

      console.warn(
        `[roblox] Inventory API returned ${response.status}; retry ${attempt + 1}/${maxAttempts}.`
      );
    } catch (error) {
      if (error instanceof BudgetExceededError) throw error;
      if (attempt === maxAttempts) throw error;
      console.warn(`[roblox] Inventory request failed; retry ${attempt + 1}/${maxAttempts}.`);
    }

    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }

  throw new Error("Roblox Inventory API request failed after retries.");
}

export type BadgeCount = {
  count: number;
  /** False when pagination stopped early. The count is then a lower bound. */
  complete: boolean;
};

export async function getRobloxBadgeCount(
  userId: number,
  apiKey: string,
  budget?: Budget,
  maxPages = MAX_INVENTORY_PAGES
): Promise<BadgeCount> {
  let count = 0;
  let pageToken: string | null = null;
  let pages = 0;

  do {
    if (pages >= maxPages) return { count, complete: false };

    const params = new URLSearchParams({ filter: "badges=true", maxPageSize: "100" });
    if (pageToken) params.set("pageToken", pageToken);

    const response = await fetchInventoryPage(
      `https://apis.roblox.com/cloud/v2/users/${userId}/inventory-items?${params.toString()}`,
      apiKey,
      budget
    );

    if (!response.ok) {
      const details = await response.text();
      throw new Error(`Roblox Inventory API failed (${response.status}): ${details.slice(0, 400)}`);
    }

    const page = (await response.json()) as {
      inventoryItems?: unknown[];
      nextPageToken?: string | null;
    };

    const items = page.inventoryItems || [];
    count += items.length;
    pageToken = page.nextPageToken || null;
    pages += 1;

    // Roblox may return an empty final page with a token after an exact page-size match.
    if (items.length === 0) break;
  } while (pageToken);

  return { count, complete: true };
}

export type MilestoneOutcome = { awarded: number; badgeCount: number; complete: boolean };

/**
 * Counts a member's Roblox badges and awards every badge-count milestone they qualify for.
 * Progress is only stored when the count is complete; awards are always safe because a
 * partial count is a lower bound.
 */
export async function awardRobloxMilestones(
  env: Env,
  memberId: string,
  robloxUserId: number | string,
  definitions: MilestoneDefinition[],
  budget?: Budget
): Promise<MilestoneOutcome> {
  const milestones = definitions.filter((achievement) => {
    const target = Number(achievement.requirement_value?.count);
    return Number.isSafeInteger(target) && target > 0;
  });

  if (milestones.length === 0) return { awarded: 0, badgeCount: 0, complete: true };

  if (!env.ROBLOX_API_KEY) {
    throw new Error("ROBLOX_API_KEY is missing from Worker secrets.");
  }

  const { count: badgeCount, complete } = await getRobloxBadgeCount(
    Number(robloxUserId),
    env.ROBLOX_API_KEY,
    budget
  );

  if (complete) {
    const progressResponse = await supabaseRequest(
      env,
      "achievement_progress?on_conflict=user_id,achievement_id",
      "POST",
      milestones.map((achievement) => ({
        user_id: memberId,
        achievement_id: achievement.id,
        current_value: badgeCount,
        updated_at: new Date().toISOString(),
      })),
      "resolution=merge-duplicates,return=minimal",
      budget
    );

    if (!progressResponse.ok) {
      const details = await progressResponse.text();
      throw new Error(
        `Could not save Roblox badge-count progress (${progressResponse.status}): ${details.slice(0, 500)}`
      );
    }
  }

  const eligible = milestones.filter(
    (achievement) => badgeCount >= Number(achievement.requirement_value.count)
  );

  if (eligible.length === 0) return { awarded: 0, badgeCount, complete };

  const response = await supabaseRequest(
    env,
    "user_achievements?on_conflict=user_id,achievement_id",
    "POST",
    eligible.map((achievement) => ({
      user_id: memberId,
      achievement_id: achievement.id,
      metadata: { award_source: "roblox_badge_count", roblox_badge_count: badgeCount },
    })),
    "resolution=ignore-duplicates,return=representation",
    budget
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Could not save Roblox badge-count achievements (${response.status}): ${details.slice(0, 500)}`
    );
  }

  const awarded = (await response.json()) as unknown[];
  return { awarded: awarded.length, badgeCount, complete };
}
