import type { Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { isRecord, validUsername } from "../lib/validation.ts";

/**
 * POST /api/profile/username
 * Verifies the current password against Supabase Auth before changing a username.
 * The browser never gets the service-role key and cannot bypass this route because
 * the database trigger also rejects direct client-side username updates.
 */
async function changeUsername(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);
  if (!memberId) return jsonError("Please sign in again.", 401);

  const body = await readJson(request);
  if (!isRecord(body) || !validUsername(body.username) ||
      typeof body.password !== "string" || body.password.length < 1 || body.password.length > 256) {
    return jsonError("Enter a valid username and your current password.", 400);
  }

  const username = body.username.toLowerCase();
  const authorization = request.headers.get("Authorization");
  if (!authorization) return jsonError("Please sign in again.", 401);

  const userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userResponse.ok) return jsonError("Your session could not be verified. Sign in again.", 401);

  const user = await userResponse.json() as { id?: string; email?: string };
  if (!user.id || user.id.toLowerCase() !== memberId.toLowerCase() || !user.email) {
    return jsonError("Your account could not be verified.", 401);
  }

  // Password grant verifies the credential without logging or returning it to the client.
  const passwordResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: user.email, password: body.password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!passwordResponse.ok) {
    return jsonError("That password is incorrect. Your username was not changed.", 403);
  }

  const verified = await passwordResponse.json() as { user?: { id?: string } };
  if (verified.user?.id?.toLowerCase() !== memberId.toLowerCase()) {
    return jsonError("The password did not verify this account.", 403);
  }

  const update = await supabaseRequest(
    env,
    `profiles?id=eq.${encodeURIComponent(memberId)}`,
    "PATCH",
    { username },
    "return=representation",
    budget,
  );

  if (update.status === 409 || update.status === 23505) {
    return jsonError("That username is already taken.", 409);
  }
  if (!update.ok) {
    const details = await update.text();
    if (details.includes("23505") || details.toLowerCase().includes("duplicate key")) {
      return jsonError("That username is already taken.", 409);
    }
    console.error("[profile] username update failed:", update.status, details.slice(0, 240));
    return jsonError("Could not update your username. Please try again.", 500);
  }

  const rows = await update.json() as { username?: string }[];
  return json({ success: true, username: rows[0]?.username ?? username });
}

export async function handleProfile(request: Request, env: Env, url: URL): Promise<Response | null> {
  if (url.pathname !== "/api/profile/username") return null;
  if (request.method !== "POST") return methodNotAllowed();
  return changeUsername(request, env);
}
