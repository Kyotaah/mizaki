/**
 * Best-effort, in-memory rate limiter.
 *
 * Free Workers plans cannot rely on shared storage for counters, so limits are tracked
 * per isolate. That is not a hard guarantee across the whole network, but it stops a single
 * client from hammering the Roblox proxy endpoints from one location and it costs nothing.
 */

type Entry = { count: number; resetAt: number };

const entries = new Map<string, Entry>();
const MAX_ENTRIES = 5000;

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

export function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  now: number = Date.now()
): RateLimitResult {
  if (entries.size > MAX_ENTRIES) {
    for (const [entryKey, entry] of entries) {
      if (entry.resetAt <= now) entries.delete(entryKey);
    }
    // Still too big (many distinct clients in one window): start fresh rather than grow forever.
    if (entries.size > MAX_ENTRIES) entries.clear();
  }

  const current = entries.get(key);

  if (!current || current.resetAt <= now) {
    entries.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  current.count += 1;

  if (current.count > limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimits(): void {
  entries.clear();
}

type Rule = { prefix: string; bucket: string; limit: number; windowSeconds: number };

/** First matching rule wins. Order from most to least specific. */
const RULES: Rule[] = [
  { prefix: "/api/presence/exchange", bucket: "presence-exchange", limit: 8, windowSeconds: 60 },
  { prefix: "/api/presence/pairing", bucket: "presence-pairing", limit: 6, windowSeconds: 60 },
  { prefix: "/api/presence/", bucket: "presence", limit: 90, windowSeconds: 60 },
  { prefix: "/api/mochy/exchange", bucket: "mochy-exchange", limit: 8, windowSeconds: 60 },
  { prefix: "/api/mochy/pairing", bucket: "mochy-pairing", limit: 6, windowSeconds: 60 },
  { prefix: "/api/mochy/", bucket: "mochy", limit: 90, windowSeconds: 60 },
  { prefix: "/api/link-preview", bucket: "preview", limit: 35, windowSeconds: 60 },
  { prefix: "/api/roblox/verification/", bucket: "verify", limit: 10, windowSeconds: 60 },
  { prefix: "/api/achievements/check", bucket: "check", limit: 8, windowSeconds: 60 },
  { prefix: "/api/roblox/showcase/", bucket: "showcase", limit: 12, windowSeconds: 60 },
  { prefix: "/api/roblox/", bucket: "roblox", limit: 45, windowSeconds: 60 },
  { prefix: "/api/admin/", bucket: "admin", limit: 120, windowSeconds: 60 },
  { prefix: "/api/", bucket: "api", limit: 120, windowSeconds: 60 },
];

export function ruleFor(pathname: string): Rule {
  return RULES.find((rule) => pathname.startsWith(rule.prefix)) ?? RULES[RULES.length - 1];
}

export function clientKey(request: Request): string {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("x-forwarded-for") || "unknown";
}
