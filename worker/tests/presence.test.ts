import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.ts";
import { cleanupExpiredPresence } from "../routes/presence.ts";
import { resetRateLimits } from "../lib/ratelimit.ts";

const SUPABASE_URL = "https://example.supabase.co";
const ctx = { waitUntil: () => undefined };
const OWNER_ID = "10000000-0000-4000-8000-000000000001";
const FRIEND_ID = "20000000-0000-4000-8000-000000000002";
const STRANGER_ID = "30000000-0000-4000-8000-000000000003";

type Settings = { user_id: string; enabled: boolean; visibility: string };
type Activity = {
  user_id: string; source_key: string; activity_key: string; activity_type: string;
  app_id: string; app_name: string; details: string; state: string;
  started_at: string; updated_at: string; expires_at: string;
};
type Friendship = { requester_id: string; addressee_id: string; status: string };
type Pairing = { user_id: string; source_key: string; code_hash: string; expires_at: string; consumed_at: string | null };
type SourceDevice = { id: string; user_id: string; source_key: string; token_hash: string; device_name: string; last_seen_at: string };

let originalFetch: typeof fetch;
let settings: Settings[];
let activities: Activity[];
let friendships: Friendship[];
let pairings: Pairing[];
let sourceDevices: SourceDevice[];

function reply(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function tokenUser(token: string): string | null {
  if (token === "owner-token") return OWNER_ID;
  if (token === "friend-token") return FRIEND_ID;
  if (token === "stranger-token") return STRANGER_ID;
  return null;
}

async function call(path: string, method = "GET", body?: unknown, token = "owner-token") {
  return worker.fetch(new Request(`https://mizaki.test${path}`, {
    method,
    headers: body === undefined ? { Authorization: `Bearer ${token}` } : authHeaders(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  }), {
    ASSETS: { fetch: async () => new Response("asset") },
    SUPABASE_URL,
    SUPABASE_SECRET_KEY: "service-secret",
  }, ctx);
}

async function publicCall(path: string, token?: string) {
  return worker.fetch(new Request(`https://mizaki.test${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }), {
    ASSETS: { fetch: async () => new Response("asset") },
    SUPABASE_URL,
    SUPABASE_SECRET_KEY: "service-secret",
  }, ctx);
}

beforeEach(() => {
  resetRateLimits();
  settings = [];
  activities = [];
  friendships = [];
  pairings = [];
  sourceDevices = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl);
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};

    if (url.href === `${SUPABASE_URL}/auth/v1/user`) {
      const bearer = new Headers(init?.headers).get("Authorization") || "";
      const id = tokenUser(bearer.replace(/^Bearer /, ""));
      return id ? reply({ id }) : reply({ message: "bad token" }, 401);
    }
    if (!url.href.startsWith(`${SUPABASE_URL}/rest/v1/`)) return reply({ message: "unexpected" }, 500);

    const table = url.pathname.split("/").at(-1);
    const eq = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "") ?? "";


    if (table === "activity_source_pairings") {
      if (method === "DELETE") {
        const userId = eq("user_id");
        const onlyUnconsumed = url.searchParams.get("consumed_at") === "is.null";
        pairings = pairings.filter((row) => row.user_id !== userId || (onlyUnconsumed && row.consumed_at !== null));
        return new Response(null, { status: 204 });
      }
      if (method === "POST") {
        pairings.push({ ...(body as unknown as Pairing), consumed_at: null });
        return new Response(null, { status: 201 });
      }
      if (method === "PATCH") {
        const row = pairings.find((item) => item.code_hash === eq("code_hash") &&
          item.consumed_at === null && new Date(item.expires_at).getTime() > Date.now());
        if (!row) return reply([]);
        row.consumed_at = String(body.consumed_at);
        return reply([{ user_id: row.user_id, source_key: row.source_key }]);
      }
    }

    if (table === "activity_source_devices") {
      if (method === "POST") {
        const device = {
          id: "40000000-0000-4000-8000-000000000004",
          ...(body as unknown as Omit<SourceDevice, "id">),
        };
        sourceDevices.push(device);
        return new Response(null, { status: 201 });
      }
      if (method === "GET") {
        const rows = sourceDevices.filter((row) =>
          url.searchParams.has("user_id") ? row.user_id === eq("user_id") : row.token_hash === eq("token_hash")
        );
        return reply(rows);
      }
      if (method === "PATCH") {
        const row = sourceDevices.find((item) => item.token_hash === eq("token_hash"));
        if (row) Object.assign(row, body);
        return new Response(null, { status: 204 });
      }
      if (method === "DELETE") {
        const id = eq("id");
        const userId = eq("user_id");
        sourceDevices = sourceDevices.filter((row) => (id && row.id !== id) || (userId && row.user_id !== userId));
        return new Response(null, { status: 204 });
      }
    }

    if (table === "mochy_presence_settings" && method === "PATCH") {
      return new Response(null, { status: 204 });
    }

    if (table === "mochy_presence" && method === "DELETE") {
      return new Response(null, { status: 204 });
    }

    if (table === "activity_presence_settings") {
      if (method === "GET") return reply(settings.filter((row) => row.user_id === eq("user_id")));
      if (method === "POST") {
        const existing = settings.find((row) => row.user_id === body.user_id);
        if (existing) Object.assign(existing, body);
        else settings.push(body as unknown as Settings);
        return new Response(null, { status: 201 });
      }
    }

    if (table === "activity_presence") {
      if (method === "POST") {
        const existing = activities.find((row) =>
          row.user_id === body.user_id && row.source_key === body.source_key && row.activity_key === body.activity_key
        );
        if (existing) Object.assign(existing, body);
        else activities.push(body as unknown as Activity);
        return new Response(null, { status: 201 });
      }
      if (method === "DELETE") {
        const expiryBefore = url.searchParams.get("expires_at")?.replace(/^lt\./, "");
        if (expiryBefore) {
          activities = activities.filter((row) => new Date(row.expires_at).getTime() >= new Date(expiryBefore).getTime());
        } else {
          const userId = eq("user_id");
          const sourceKey = eq("source_key");
          const activityKey = eq("activity_key");
          activities = activities.filter((row) =>
            row.user_id !== userId ||
            (sourceKey && row.source_key !== sourceKey) ||
            (activityKey && row.activity_key !== activityKey)
          );
        }
        return new Response(null, { status: 204 });
      }
      if (method === "GET") {
        const userId = eq("user_id");
        const expiry = url.searchParams.get("expires_at")?.replace(/^gt\./, "");
        return reply(activities
          .filter((row) => row.user_id === userId && (!expiry || new Date(row.expires_at) > new Date(expiry)))
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .slice(0, Number(url.searchParams.get("limit") || 100))
        );
      }
    }

    if (table === "friendships" && method === "GET") {
      return reply(friendships.filter((row) =>
        row.status === "accepted" &&
        row.requester_id === eq("requester_id") &&
        row.addressee_id === eq("addressee_id")
      ).map(() => ({ id: "friendship-id" })));
    }

    return reply({ message: `unmocked ${method} ${table}` }, 500);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("Phase 2.5 shared activity presence", () => {
  it("keeps sharing off and Friends visibility as the safe default", async () => {
    const response = await call("/api/presence/settings");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { enabled: false, visibility: "friends", devices: [] });
  });

  it("rejects activity writes until the member opts in", async () => {
    const response = await call("/api/presence/activity", "PUT", {
      sourceKey: "android-usage", activityKey: "foreground", activityType: "game", appName: "Example Game",
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { accepted: false, reason: "sharing_disabled" });
    assert.equal(activities.length, 0);
  });

  it("validates source, activity key, type and app name", async () => {
    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "friends" });
    const base = { sourceKey: "android-usage", activityKey: "foreground", activityType: "game", appName: "Example Game" };
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, sourceKey: "untrusted-source" })).status, 400);
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, activityKey: "../private" })).status, 400);
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, activityType: "secret" })).status, 400);
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, sourceKey: "game-sdk" })).status, 400);
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, sourceKey: "mochy" })).status, 400);
    assert.equal((await call("/api/presence/activity", "PUT", { ...base, appName: " " })).status, 400);
  });

  it("upserts a bounded activity and assigns its own 90-second expiry", async () => {
    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "friends" });
    const before = Date.now();
    const response = await call("/api/presence/activity", "PUT", {
      sourceKey: "android-usage",
      activityKey: "foreground",
      activityType: "game",
      appId: "com.example.game",
      appName: "Example Game",
      details: "A".repeat(220),
      state: "Playing",
      startedAt: "2099-01-01T00:00:00.000Z",
    });
    assert.equal(response.status, 200);
    assert.equal(activities.length, 1);
    assert.equal(activities[0].details.length, 180);
    assert.equal(activities[0].started_at, activities[0].updated_at);
    const expiresAt = new Date(activities[0].expires_at).getTime();
    assert.ok(expiresAt - before >= 89_000 && expiresAt - before <= 92_000);
    assert.equal((await response.json() as { accepted: boolean }).accepted, true);
  });

  it("allows Everyone, permits accepted Friends only, and hides from strangers", async () => {
    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "everyone" });
    await call("/api/presence/activity", "PUT", {
      sourceKey: "manual", activityKey: "status", activityType: "custom", appName: "Testing",
      details: "Trying Phase 2.5",
    });
    const everyone = await publicCall(`/api/presence/profile?userId=${OWNER_ID}`);
    assert.equal((await everyone.json() as { activities: unknown[] }).activities.length, 1);

    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "friends" });
    friendships.push({ requester_id: OWNER_ID, addressee_id: FRIEND_ID, status: "accepted" });
    const friend = await publicCall(`/api/presence/profile?userId=${OWNER_ID}`, "friend-token");
    assert.equal((await friend.json() as { activities: unknown[] }).activities.length, 1);
    const stranger = await publicCall(`/api/presence/profile?userId=${OWNER_ID}`, "stranger-token");
    assert.equal((await stranger.json() as { activities: unknown[] }).activities.length, 0);
    const signedOut = await publicCall(`/api/presence/profile?userId=${OWNER_ID}`);
    assert.equal((await signedOut.json() as { activities: unknown[] }).activities.length, 0);
  });

  it("hides Nobody visibility and clears all rows when sharing is disabled", async () => {
    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "friends" });
    await call("/api/presence/activity", "PUT", {
      sourceKey: "manual", activityKey: "one", activityType: "custom", appName: "Test one",
    });
    await call("/api/presence/activity", "PUT", {
      sourceKey: "android-usage", activityKey: "two", activityType: "game", appName: "Test two",
    });
    const nobody = await call("/api/presence/settings", "PUT", { enabled: true, visibility: "nobody" });
    assert.equal(nobody.status, 200);
    const hidden = await publicCall(`/api/presence/profile?userId=${OWNER_ID}`);
    assert.equal((await hidden.json() as { activities: unknown[] }).activities.length, 0);

    const disabled = await call("/api/presence/settings", "PUT", { enabled: false, visibility: "everyone" });
    assert.equal(disabled.status, 200);
    assert.equal(activities.length, 0);
  });

  it("deletes only the member's selected source activity", async () => {
    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "everyone" });
    for (const [sourceKey, activityKey] of [["manual", "one"], ["android-usage", "two"]] as const) {
      await call("/api/presence/activity", "PUT", {
        sourceKey, activityKey, activityType: "app", appName: activityKey,
      });
    }
    const deleted = await call("/api/presence/activity?sourceKey=manual&activityKey=one", "DELETE");
    assert.equal(deleted.status, 200);
    assert.equal(activities.length, 1);
    assert.equal(activities[0].activity_key, "two");
  });


  it("pairs a game integration with a one-time code and a revocable hashed credential", async () => {
    const created = await call("/api/presence/pairing", "POST", { sourceKey: "game-sdk" });
    assert.equal(created.status, 200);
    const pairing = await created.json() as { code: string; expiresAt: string };
    assert.match(pairing.code, /^[A-HJ-NP-Z2-9]{12}$/);
    assert.ok(new Date(pairing.expiresAt).getTime() > Date.now());
    assert.equal(pairings[0].code_hash.includes(pairing.code), false);

    const exchanged = await publicCall("/api/presence/exchange");
    assert.equal(exchanged.status, 405); // GET is not accepted by the exchange route.
    const exchange = await worker.fetch(new Request("https://mizaki.test/api/presence/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pairing.code, deviceName: "Game connector" }),
    }), {
      ASSETS: { fetch: async () => new Response("asset") },
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: "service-secret",
    }, ctx);
    assert.equal(exchange.status, 200);
    const credentials = await exchange.json() as { accessToken: string; sourceKey: string };
    assert.equal(credentials.sourceKey, "game-sdk");
    assert.ok(credentials.accessToken.length >= 40);
    assert.equal(sourceDevices.length, 1);
    assert.notEqual(sourceDevices[0].token_hash, credentials.accessToken);

    await call("/api/presence/settings", "PUT", { enabled: true, visibility: "everyone" });
    const published = await call("/api/presence/activity", "PUT", {
      sourceKey: "game-sdk",
      activityKey: "experience",
      activityType: "game",
      appId: "com.example.game",
      appName: "Example Game",
      details: "In a match",
      state: "Playing",
    }, credentials.accessToken);
    assert.equal(published.status, 200);
    assert.equal(activities.length, 1);

    const invalidSource = await call("/api/presence/activity", "PUT", {
      sourceKey: "android-usage",
      activityKey: "foreground",
      activityType: "app",
      appName: "Other app",
    }, credentials.accessToken);
    assert.equal(invalidSource.status, 400);

    const settingsResponse = await call("/api/presence/settings");
    const settingsBody = await settingsResponse.json() as { devices: { id: string }[] };
    assert.equal(settingsBody.devices.length, 1);

    const revoked = await call("/api/presence/devices?id=40000000-0000-4000-8000-000000000004", "DELETE");
    assert.equal(revoked.status, 200);
    assert.equal(sourceDevices.length, 0);
    assert.equal(activities.length, 0);
    const afterRevoke = await call("/api/presence/activity", "PUT", {
      sourceKey: "game-sdk", activityKey: "experience", activityType: "game", appName: "Example Game",
    }, credentials.accessToken);
    assert.equal(afterRevoke.status, 401);

    const replay = await worker.fetch(new Request("https://mizaki.test/api/presence/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pairing.code }),
    }), {
      ASSETS: { fetch: async () => new Response("asset") },
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: "service-secret",
    }, ctx);
    assert.equal(replay.status, 400);
  });

  it("removes expired rows during scheduled cleanup", async () => {
    const old = new Date(Date.now() - 120_000).toISOString();
    activities.push({
      user_id: OWNER_ID, source_key: "manual", activity_key: "old", activity_type: "custom",
      app_id: "", app_name: "Old activity", details: "", state: "",
      started_at: old, updated_at: old, expires_at: old,
    });
    activities.push({
      user_id: OWNER_ID, source_key: "manual", activity_key: "fresh", activity_type: "custom",
      app_id: "", app_name: "Fresh activity", details: "", state: "",
      started_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    });
    await cleanupExpiredPresence({
      ASSETS: { fetch: async () => new Response("asset") },
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: "service-secret",
    });
    assert.deepEqual(activities.map((row) => row.activity_key), ["fresh"]);
  });
});
