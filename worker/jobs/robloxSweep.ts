import type { Env, MilestoneDefinition } from "../types.ts";
import { BudgetExceededError, DEFAULT_SUBREQUEST_LIMIT, newBudget, remaining } from "../lib/budget.ts";
import { awardRobloxMilestones } from "../lib/roblox.ts";
import { supabaseRequest } from "../lib/supabase.ts";

/** Most profiles a single run will look at. The request budget usually stops it sooner. */
const BATCH_SIZE = 10;

/**
 * Minimum requests needed to process one more profile:
 * 1 inventory page + 1 progress write + 1 award write.
 */
const MIN_REQUESTS_PER_PROFILE = 3;

export type SweepResult = {
  definitions: number;
  profilesChecked: number;
  profileFailures: number;
  awarded: number;
  stoppedEarly: boolean;
  requestsUsed: number;
};

/**
 * Scheduled job: awards Roblox badge-count milestones to linked members.
 *
 * Free Workers plans allow roughly 50 outbound requests per run, so instead of walking every
 * member each time, each run takes the members that were checked longest ago, works until the
 * request budget is nearly spent, then records who it finished. Over a day of hourly runs every
 * member is covered, and a growing user base only means more runs per member, never a crash.
 *
 * `requestLimit` is the total outbound requests allowed for the run. One of them is reserved
 * for the final "mark as checked" update.
 */
export async function runRobloxMilestoneSweep(
  env: Env,
  requestLimit: number = DEFAULT_SUBREQUEST_LIMIT
): Promise<SweepResult> {
  const budget = newBudget(requestLimit - 1);

  const result: SweepResult = {
    definitions: 0,
    profilesChecked: 0,
    profileFailures: 0,
    awarded: 0,
    stoppedEarly: false,
    requestsUsed: 0,
  };

  const definitionsResponse = await supabaseRequest(
    env,
    "achievement_definitions?select=id,requirement_value&requirement_type=eq.roblox_badge_count&award_mode=eq.automatic&is_active=eq.true",
    "GET",
    undefined,
    undefined,
    budget
  );

  if (!definitionsResponse.ok) {
    throw new Error("Could not load Roblox milestone definitions.");
  }

  const definitions = (await definitionsResponse.json()) as MilestoneDefinition[];
  result.definitions = definitions.length;

  if (definitions.length === 0) {
    result.requestsUsed = budget.used;
    return result;
  }

  const profilesResponse = await supabaseRequest(
    env,
    `profiles?select=id,roblox_user_id&roblox_user_id=not.is.null&order=roblox_badges_checked_at.asc.nullsfirst&limit=${BATCH_SIZE}`,
    "GET",
    undefined,
    undefined,
    budget
  );

  if (!profilesResponse.ok) {
    throw new Error("Could not load linked Roblox profiles.");
  }

  const profiles = (await profilesResponse.json()) as {
    id: string;
    roblox_user_id: number | string;
  }[];

  const finished: string[] = [];

  for (const profile of profiles) {
    if (remaining(budget) < MIN_REQUESTS_PER_PROFILE) {
      result.stoppedEarly = true;
      break;
    }

    try {
      const outcome = await awardRobloxMilestones(
        env,
        profile.id,
        profile.roblox_user_id,
        definitions,
        budget
      );
      result.awarded += outcome.awarded;
      finished.push(profile.id);
    } catch (error) {
      if (error instanceof BudgetExceededError) {
        // Not finished: leave this member at the front of the queue for the next run.
        result.stoppedEarly = true;
        break;
      }

      // A permanent failure (for example a deleted Roblox account) must not block the queue,
      // so the member is still marked as checked and retried on the normal rotation.
      result.profileFailures += 1;
      finished.push(profile.id);
      console.error(
        "[roblox sweep] A linked profile check failed:",
        error instanceof Error ? error.message : "Unknown error."
      );
    }

    result.profilesChecked += 1;
  }

  let requestsUsed = budget.used;

  if (finished.length > 0) {
    // This is the one request reserved when the budget was created.
    const ids = finished.map((id) => encodeURIComponent(id)).join(",");
    const update = await supabaseRequest(
      env,
      `profiles?id=in.(${ids})`,
      "PATCH",
      { roblox_badges_checked_at: new Date().toISOString() },
      "return=minimal"
    );

    requestsUsed += 1;

    if (!update.ok) {
      console.error("[roblox sweep] Could not record check times:", update.status);
    }
  }

  result.requestsUsed = requestsUsed;
  return result;
}
