import { HttpError, type Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, readJson } from "../lib/http.ts";
import {
  buildShowcase,
  isEmptyShowcase,
  mergeShowcase,
  readSavedShowcase,
  type Showcase,
} from "../lib/showcase.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { UUID_REGEX, isRecord } from "../lib/validation.ts";

/** A member can refresh their own showcase this often. */
export const OWN_COOLDOWN_MS = 5 * 60 * 1000;
/** Anyone signed in can fill in a stale showcase for someone else, but not more often than this. */
export const OTHER_COOLDOWN_MS = 6 * 60 * 60 * 1000;

type SavedRow = { roblox_user_id: number; fetched_at: string; data: unknown };

function reply(showcase: Showcase | null, fetchedAt: string | null, refreshed: boolean, retryAfterSeconds = 0): Response {
  return json({ refreshed, fetchedAt, retryAfterSeconds, showcase });
}

/**
 * POST /api/roblox/showcase/refresh   { userId?: string }
 *
 * Asks Roblox for a member's badges and saves the answer for the profile to read. Members refresh
 * their own; anyone signed in can top up someone else's once it has gone stale. Because the
 * answer is saved, viewing a profile never waits on Roblox, and each member costs Roblox at most
 * one refresh per cooldown no matter how many people look.
 */
export async function refreshShowcase(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);
  if (!memberId) return jsonError("Please sign in to MIZAKI first.", 401);

  const body = await readJson(request);
  const asked = isRecord(body) ? body.userId : undefined;

  if (asked !== undefined && (typeof asked !== "string" || !UUID_REGEX.test(asked))) {
    return jsonError("That member id is not valid.", 400);
  }

  const targetId = (asked as string | undefined)?.toLowerCase() ?? memberId;
  const own = targetId === memberId.toLowerCase();

  const profileResponse = await supabaseRequest(
    env,
    `profiles?select=roblox_user_id&id=eq.${encodeURIComponent(targetId)}&limit=1`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!profileResponse.ok) throw new HttpError(500, "Could not load that profile.");

  const profile = ((await profileResponse.json()) as { roblox_user_id: number | null }[])[0];
  const robloxUserId = Number(profile?.roblox_user_id);

  if (!profile || !Number.isSafeInteger(robloxUserId) || robloxUserId <= 0) {
    return jsonError("No Roblox account is linked to that profile.", 404);
  }

  const savedResponse = await supabaseRequest(
    env,
    `roblox_showcase?select=roblox_user_id,fetched_at,data&user_id=eq.${encodeURIComponent(targetId)}&limit=1`,
    "GET",
    undefined,
    undefined,
    budget
  );
  if (!savedResponse.ok) throw new HttpError(500, "Could not load the saved showcase.");

  const saved = ((await savedResponse.json()) as SavedRow[])[0];
  // A row saved for a different Roblox account (the member relinked) is not worth keeping.
  const current = saved && Number(saved.roblox_user_id) === robloxUserId ? saved : null;
  const previous = current ? readSavedShowcase(current.data) : null;

  if (current && previous) {
    const age = Date.now() - Date.parse(current.fetched_at);
    const wait = (own ? OWN_COOLDOWN_MS : OTHER_COOLDOWN_MS) - age;
    if (Number.isFinite(age) && wait > 0) {
      return reply(previous, current.fetched_at, false, Math.ceil(wait / 1000));
    }
  }

  const fresh = await buildShowcase(env, robloxUserId, previous, budget);

  if (isEmptyShowcase(fresh)) {
    return jsonError("Roblox didn't answer. Try again in a minute.", 502);
  }

  const showcase = mergeShowcase(previous, fresh);
  const fetchedAt = new Date().toISOString();

  const save = await supabaseRequest(
    env,
    "roblox_showcase?on_conflict=user_id",
    "POST",
    { user_id: targetId, roblox_user_id: robloxUserId, data: showcase, fetched_at: fetchedAt },
    "resolution=merge-duplicates,return=minimal",
    budget
  );

  if (!save.ok) {
    console.error("[showcase] could not save:", save.status, (await save.text()).slice(0, 300));
    return jsonError("Could not save the Roblox badges. Please try again.", 500);
  }

  return reply(showcase, fetchedAt, true, own ? Math.ceil(OWN_COOLDOWN_MS / 1000) : 0);
}
