import type { Ctx } from "../types.ts";

type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

function getEdgeCache(): EdgeCache | null {
  const storage = (globalThis as { caches?: { default?: EdgeCache } }).caches;
  return storage?.default ?? null;
}

/**
 * Serves a GET response from Cloudflare's edge cache for `ttlSeconds`.
 *
 * Public Roblox lookups are the same for everyone, so caching them cuts Roblox API calls,
 * worker subrequests and latency without any paid service. Browsers are told not to cache.
 * Where the Cache API is unavailable (for example on *.workers.dev) this simply calls produce().
 */
export async function withEdgeCache(
  request: Request,
  ctx: Ctx,
  ttlSeconds: number,
  produce: () => Promise<Response>
): Promise<Response> {
  const cache = getEdgeCache();
  if (!cache || request.method !== "GET") return produce();

  const key = new Request(request.url, { method: "GET" });

  try {
    const hit = await cache.match(key);
    if (hit) return toClientResponse(hit);
  } catch {
    // Treat cache errors as a miss.
  }

  const fresh = await produce();
  if (fresh.status !== 200) return fresh;

  try {
    const stored = new Response(fresh.clone().body, fresh);
    stored.headers.set("Cache-Control", `public, s-maxage=${ttlSeconds}`);
    ctx.waitUntil(cache.put(key, stored).catch(() => undefined));
  } catch {
    // Caching is an optimisation only.
  }

  return fresh;
}

function toClientResponse(cached: Response): Response {
  const response = new Response(cached.body, cached);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
