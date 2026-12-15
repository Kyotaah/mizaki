/**
 * Shared types for the MIZAKI Worker.
 *
 * These are declared locally (instead of pulling in @cloudflare/workers-types) so the
 * Worker can be type-checked with the same TypeScript the frontend uses.
 */
export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  ROBLOX_API_KEY?: string;

  /** Discord application Ed25519 public key from Developer Portal. */
  DISCORD_APP_PUBLIC_KEY?: string;
  /** Fine-grained GitHub token; stored as a Cloudflare Worker secret. */
  DEV_BOT_GITHUB_TOKEN?: string;
  /** Comma-separated numeric Discord user IDs permitted to mutate the repository. */
  DEV_BOT_OWNER_IDS?: string;
  /** HMAC key used to sign short-lived release confirmation buttons. */
  DEV_BOT_ACTION_SECRET?: string;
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
