import { HttpError, type Ctx, type Env } from "./types.ts";
import { BudgetExceededError } from "./lib/budget.ts";
import { json, jsonError } from "./lib/http.ts";
import { checkRateLimit, clientKey, ruleFor } from "./lib/ratelimit.ts";
import { runRobloxMilestoneSweep } from "./jobs/robloxSweep.ts";
import { handleAchievements } from "./routes/achievements.ts";
import { handleAdmin } from "./routes/admin.ts";
import { handleRoblox } from "./routes/roblox.ts";
import { handleLinkPreview } from "./routes/linkPreview.ts";
import { handleProfile } from "./routes/profile.ts";
import { handleMochy } from "./routes/mochy.ts";
import { cleanupExpiredPresence, handlePresence } from "./routes/presence.ts";
import { handleDevBot } from "./routes/devbot.ts";

interface ScheduledEventLike {
  cron?: string;
}

async function handleApi(request: Request, env: Env, ctx: Ctx, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }

  // Discord interactions have their own Ed25519 authentication and must not depend on Supabase.
  if (url.pathname === "/api/devbot/interactions") {
    return handleDevBot(request, env);
  }

  if (url.pathname === "/api/health") {
    return json({
      ok: true,
      supabase: Boolean(env.SUPABASE_URL && env.SUPABASE_SECRET_KEY),
      robloxApiKey: Boolean(env.ROBLOX_API_KEY),
      devBot: Boolean(env.DISCORD_APP_PUBLIC_KEY && env.DEV_BOT_GITHUB_TOKEN && env.DEV_BOT_OWNER_IDS && env.DEV_BOT_ACTION_SECRET),
    });
  }

  if (url.pathname === "/api/link-preview") return handleLinkPreview(request, url);

  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    console.error("[config] SUPABASE_URL or SUPABASE_SECRET_KEY is missing.");
    return jsonError("Server configuration is incomplete.", 500);
  }

  const rule = ruleFor(url.pathname);
  const limited = checkRateLimit(`${rule.bucket}:${clientKey(request)}`, rule.limit, rule.windowSeconds);
  if (!limited.allowed) {
    return new Response(JSON.stringify({ error: "Too many requests. Please slow down." }), {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": String(limited.retryAfterSeconds),
      },
    });
  }

  const response =
    (await handleAdmin(request, env, url)) ??
    (await handleRoblox(request, env, url, ctx)) ??
    (await handleAchievements(request, env, url)) ??
    (await handleProfile(request, env, url)) ??
    (await handlePresence(request, env, url)) ??
    (await handleMochy(request, env, url));

  return response ?? jsonError("API endpoint not found.", 404);
}

export default {
  async scheduled(event: ScheduledEventLike, env: Env, _ctx: Ctx): Promise<void> {
    console.log(`[cron] Roblox milestone sweep started (${event.cron ?? "manual"}).`);
    try {
      const result = await runRobloxMilestoneSweep(env);
      console.log("[cron] Sweep finished:", JSON.stringify(result));
    } catch (error) {
      console.error("[cron] Sweep failed:", error instanceof Error ? error.message : "Unknown error.");
      throw error;
    }
    try {
      await cleanupExpiredPresence(env);
      console.log("[cron] Expired presence cleanup completed.");
    } catch (error) {
      console.error("[cron] Presence cleanup failed:", error instanceof Error ? error.message : "Unknown error.");
      throw error;
    }
  },

  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      return await handleApi(request, env, ctx, url);
    } catch (error) {
      if (error instanceof HttpError) return jsonError(error.message, error.status);
      if (error instanceof BudgetExceededError) {
        console.error("[api] request budget exceeded:", url.pathname);
        return jsonError("That took too many steps. Please try again in a moment.", 503);
      }
      console.error(`[api] ${request.method} ${url.pathname} failed:`, error instanceof Error ? error.message : error);
      return jsonError("Something went wrong. Please try again.", 500);
    }
  },
};
