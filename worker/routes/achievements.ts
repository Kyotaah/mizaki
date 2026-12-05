import type { Env, MilestoneDefinition } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed } from "../lib/http.ts";
import { awardRobloxMilestones } from "../lib/roblox.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { UUID_REGEX } from "../lib/validation.ts";

/** Members opening the Achievements page repeatedly should not re-count badges every time. */
const BADGE_RECHECK_SECONDS = 300;

type Definition = {
  id: string;
  requirement_type: string;
  requirement_value: Record<string, unknown>;
  award_mode: string;
  is_active: boolean;
};

type ProfileRow = {
  username: string | null;
  display_name: string | null;
  roblox_user_id: number | string | null;
  roblox_badges_checked_at: string | null;
};

function isComplete(profile: ProfileRow | undefined): boolean {
  return Boolean(profile?.username?.trim() && profile?.display_name?.trim());
}

async function checkAchievements(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);

  if (!memberId) return jsonError("Please sign in first.", 401);

  const [definitionsResponse, profileResponse] = await Promise.all([
    supabaseRequest(
      env,
      "achievement_definitions?select=id,requirement_type,requirement_value,award_mode,is_active&is_active=eq.true&award_mode=eq.automatic",
      "GET",
      undefined,
      undefined,
      budget
    ),
    supabaseRequest(
      env,
      `profiles?id=eq.${encodeURIComponent(memberId)}&select=username,display_name,roblox_user_id,roblox_badges_checked_at`,
      "GET",
      undefined,
      undefined,
      budget
    ),
  ]);

  if (!definitionsResponse.ok || !profileResponse.ok) {
    return jsonError("Could not check achievements.", 500);
  }

  const definitions = (await definitionsResponse.json()) as Definition[];
  const profile = ((await profileResponse.json()) as ProfileRow[])[0];

  const eligible = definitions.filter((achievement) => {
    if (achievement.requirement_type === "account_created") return true;
    if (achievement.requirement_type === "profile_complete") return isComplete(profile);
    if (achievement.requirement_type === "roblox_linked") return Boolean(profile?.roblox_user_id);
    return false;
  });

  // Persist 0/1 progress for event-based requirements.
  const eventProgress = definitions
    .filter(
      (achievement) =>
        achievement.requirement_type === "profile_complete" ||
        achievement.requirement_type === "roblox_linked"
    )
    .map((achievement) => ({
      user_id: memberId,
      achievement_id: achievement.id,
      current_value:
        achievement.requirement_type === "profile_complete"
          ? Number(isComplete(profile))
          : Number(Boolean(profile?.roblox_user_id)),
      updated_at: new Date().toISOString(),
    }));

  if (eventProgress.length > 0) {
    const progressResponse = await supabaseRequest(
      env,
      "achievement_progress?on_conflict=user_id,achievement_id",
      "POST",
      eventProgress,
      "resolution=merge-duplicates,return=minimal",
      budget
    );

    if (!progressResponse.ok) {
      const details = await progressResponse.text();
      console.error("[achievements] progress save failed:", progressResponse.status, details.slice(0, 300));
      return jsonError("Could not save profile and Roblox-link progress.", 500);
    }
  }

  let robloxBadgeAwards = 0;

  const checkedAt = profile?.roblox_badges_checked_at
    ? new Date(profile.roblox_badges_checked_at).getTime()
    : 0;
  const recentlyChecked = Date.now() - checkedAt < BADGE_RECHECK_SECONDS * 1000;

  if (profile?.roblox_user_id && !recentlyChecked) {
    const milestoneDefinitions: MilestoneDefinition[] = definitions
      .filter((achievement) => achievement.requirement_type === "roblox_badge_count")
      .map((achievement) => ({ id: achievement.id, requirement_value: achievement.requirement_value }));

    if (milestoneDefinitions.length > 0) {
      try {
        const outcome = await awardRobloxMilestones(
          env,
          memberId,
          profile.roblox_user_id,
          milestoneDefinitions,
          budget
        );
        robloxBadgeAwards = outcome.awarded;

        await supabaseRequest(
          env,
          `profiles?id=eq.${encodeURIComponent(memberId)}`,
          "PATCH",
          { roblox_badges_checked_at: new Date().toISOString() },
          "return=minimal",
          budget
        );
      } catch (error) {
        const details = error instanceof Error ? error.message : "Unknown milestone check error.";
        console.error("[achievements] badge milestone check failed:", details);
        return jsonError("Could not check Roblox badge-count milestones.", 502);
      }
    }
  }

  if (eligible.length === 0) return json({ success: true, awarded: robloxBadgeAwards });

  const awardResponse = await supabaseRequest(
    env,
    "user_achievements?on_conflict=user_id,achievement_id",
    "POST",
    eligible.map((achievement) => ({ user_id: memberId, achievement_id: achievement.id })),
    "resolution=ignore-duplicates,return=representation",
    budget
  );

  if (!awardResponse.ok) return jsonError("Could not award achievements.", 500);

  const awarded = (await awardResponse.json()) as unknown[];

  return json({ success: true, awarded: awarded.length + robloxBadgeAwards });
}

async function earnedSecrets(url: URL, env: Env): Promise<Response> {
  const userId = url.searchParams.get("user_id") || "";

  if (!UUID_REGEX.test(userId)) return jsonError("A valid member ID is required.", 400);

  const earnedResponse = await supabaseRequest(
    env,
    `user_achievements?select=achievement_id,unlocked_at&user_id=eq.${encodeURIComponent(userId)}`
  );

  if (!earnedResponse.ok) return jsonError("Could not load earned achievements.", 500);

  const earned = (await earnedResponse.json()) as { achievement_id: string; unlocked_at: string }[];
  const ids = earned.map((item) => item.achievement_id).filter((id) => UUID_REGEX.test(id));

  if (ids.length === 0) return json({ success: true, achievements: [] });

  const definitionsResponse = await supabaseRequest(
    env,
    `achievement_definitions?select=id,name,description,category,rarity,icon,is_secret&id=in.(${ids.join(",")})&is_secret=eq.true`
  );

  if (!definitionsResponse.ok) return jsonError("Could not load secret achievement details.", 500);

  const secretDefinitions = (await definitionsResponse.json()) as {
    id: string;
    name: string;
    description: string;
    category: string;
    rarity: string;
    icon: string;
    is_secret: boolean;
  }[];

  const unlockedAt = new Map(earned.map((item) => [item.achievement_id, item.unlocked_at]));

  return json({
    success: true,
    achievements: secretDefinitions.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      rarity: item.rarity,
      icon: item.icon,
      unlocked_at: unlockedAt.get(item.id) || null,
    })),
  });
}

export async function handleAchievements(
  request: Request,
  env: Env,
  url: URL
): Promise<Response | null> {
  if (url.pathname === "/api/achievements/check") {
    if (request.method !== "POST") return methodNotAllowed();
    return checkAchievements(request, env);
  }

  if (url.pathname === "/api/achievements/earned-secrets") {
    if (request.method !== "GET") return methodNotAllowed();
    return earnedSecrets(url, env);
  }

  return null;
}
