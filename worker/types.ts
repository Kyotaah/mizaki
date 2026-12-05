/**
 * Shared types for the MIZAKI Worker.
 *
 * These are declared locally (instead of pulling in @cloudflare/workers-types) so the
 * Worker can be type-checked with the same TypeScript the frontend uses.
 */

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  /** Public project URL, set in wrangler.jsonc "vars". */
  SUPABASE_URL: string;
  /** Secret (service role / secret key). Set with `wrangler secret put` or the dashboard. */
  SUPABASE_SECRET_KEY: string;
  /** Secret. Roblox Open Cloud API key with the "inventory:read" scope. */
  ROBLOX_API_KEY?: string;
}

export interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

export interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
}

export interface MilestoneDefinition {
  id: string;
  requirement_value: Record<string, unknown>;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
