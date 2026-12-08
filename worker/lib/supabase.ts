import type { Env } from "../types.ts";
import { type Budget, spend } from "./budget.ts";

const REQUEST_TIMEOUT_MS = 10_000;

/** Calls the Supabase REST API (PostgREST) with the secret key. Server-side only. */
export async function supabaseRequest(
  env: Env,
  path: string,
  method = "GET",
  body?: unknown,
  prefer?: string,
  budget?: Budget
): Promise<Response> {
  spend(budget);

  // Supabase's new sb_secret_* keys are API keys, not JWTs. Supplying one as
  // Authorization: Bearer makes PostgREST try to parse it as a JWT and fail.
  // The apikey header alone selects the service_role for both new secret keys
  // and legacy service_role JWT keys.
  const headers: Record<string, string> = {
    apikey: env.SUPABASE_SECRET_KEY,
    "Content-Type": "application/json",
  };

  if (prefer) headers.Prefer = prefer;

  return fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** Resolves the signed-in member's id from the Bearer token, or null. */
export async function authenticate(
  request: Request,
  env: Env,
  budget?: Budget
): Promise<string | null> {
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return null;

  spend(budget);

  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: token },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) return null;

  const user = (await response.json()) as { id?: string };
  return user.id || null;
}

export type AdminCheck =
  | { ok: true; memberId: string; role: "owner" | "admin" }
  | { ok: false; error: string; status: number };

export async function requireAdmin(request: Request, env: Env): Promise<AdminCheck> {
  const memberId = await authenticate(request, env);

  if (!memberId) {
    return { ok: false, error: "Please sign in first.", status: 401 };
  }

  const response = await supabaseRequest(
    env,
    `achievement_admins?select=role&user_id=eq.${encodeURIComponent(memberId)}&limit=1`
  );

  if (!response.ok) {
    return { ok: false, error: "Could not verify admin permissions.", status: 500 };
  }

  const admins = (await response.json()) as { role: string }[];
  const role = admins[0]?.role;

  if (role !== "owner" && role !== "admin") {
    return { ok: false, error: "You do not have permission to access this feature.", status: 403 };
  }

  return { ok: true, memberId, role };
}
