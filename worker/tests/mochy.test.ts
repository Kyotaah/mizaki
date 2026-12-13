import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.ts";
import { resetRateLimits } from "../lib/ratelimit.ts";

const SUPABASE_URL = "https://example.supabase.co";
const ctx = { waitUntil: () => undefined };
const USER_ID = "10000000-0000-4000-8000-000000000001";

type Pairing = { user_id: string; code_hash: string; expires_at: string; consumed_at: string | null };
type Device = { user_id: string; token_hash: string; device_name: string; last_seen_at: string };
type Settings = { user_id: string; enabled: boolean; visibility: string };
type SharedSettings = { user_id: string; enabled: boolean; visibility: string };
type SharedActivity = { user_id: string; source_key: string; activity_key: string; activity_type: string; app_id: string; app_name: string; details: string; state: string; started_at: string; updated_at: string; expires_at: string };
type Presence = {
  user_id: string; track_title: string; artist: string; album: string;
  source_app?: string; source_package?: string;
  playback_state: string; duration_ms: number; position_ms: number;
  artwork_url: string | null; updated_at: string; expires_at: string;
};

let originalFetch: typeof fetch;
let pairings: Pairing[];
let devices: Device[];
let settings: Settings[];
let presence: Presence[];
let sharedSettings: SharedSettings[];
let sharedActivities: SharedActivity[];

function reply(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

async function call(path: string, method = "GET", body?: unknown, token = "user-token") {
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

beforeEach(() => {
  resetRateLimits();
  pairings = [];
  devices = [];
  settings = [];
  presence = [];
  sharedSettings = [];
  sharedActivities = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl);
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};

    if (url.href === `${SUPABASE_URL}/auth/v1/user`) {
      const bearer = new Headers(init?.headers).get("Authorization");
      return bearer === "Bearer user-token" ? reply({ id: USER_ID }) : reply({ message: "bad token" }, 401);
    }
    if (!url.href.startsWith(`${SUPABASE_URL}/rest/v1/`)) return reply({ message: "unexpected" }, 500);

    const table = url.pathname.split("/").at(-1);
    const eq = (key: string) => url.searchParams.get(key)?.replace(/^eq\./, "") ?? "";

    if (table === "activity_presence_settings") {
      if (method === "GET") return reply(sharedSettings.filter((row) => row.user_id === eq("user_id")));
      if (method === "POST") {
        const existing = sharedSettings.find((row) => row.user_id === body.user_id);
        if (existing) Object.assign(existing, body);
        else sharedSettings.push(body as unknown as SharedSettings);
        return new Response(null, { status: 201 });
      }
      return reply([], 405);
    }

    if (table === "activity_presence") {
      if (method === "POST") {
        const existing = sharedActivities.find((row) =>
          row.user_id === body.user_id && row.source_key === body.source_key && row.activity_key === body.activity_key
        );
        if (existing) Object.assign(existing, body);
        else sharedActivities.push(body as unknown as SharedActivity);
        return new Response(null, { status: 201 });
      }
      if (method === "DELETE") {
        const userId = eq("user_id");
        const sourceKey = eq("source_key");
        const activityKey = eq("activity_key");
        sharedActivities = sharedActivities.filter((row) =>
          row.user_id !== userId ||
          (sourceKey && row.source_key !== sourceKey) ||
          (activityKey && row.activity_key !== activityKey)
        );
        return new Response(null, { status: 204 });
      }
      return reply([], 405);
    }

    if (table === "mochy_presence_settings") {
      if (method === "GET") return reply(settings.filter((row) => row.user_id === eq("user_id")));
      if (method === "POST") {
        const existing = settings.find((row) => row.user_id === body.user_id);
        if (existing) {
          if (url.searchParams.get("on_conflict") === "user_id" &&
              new Headers(init?.headers).get("Prefer")?.includes("resolution=merge-duplicates")) {
            Object.assign(existing, body);
          }
        } else settings.push(body as unknown as Settings);
        return new Response(null, { status: 201 });
      }
      return reply([], 405);
    }

    if (table === "mochy_bridge_pairings") {
      if (method === "DELETE") {
        pairings = pairings.filter((row) => !(row.user_id === eq("user_id") &&
          (url.searchParams.get("consumed_at") !== "is.null" || row.consumed_at === null)));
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
        return reply([{ user_id: row.user_id }]);
      }
    }

    if (table === "mochy_bridge_devices") {
      if (method === "POST") {
        const existing = devices.find((row) => row.user_id === body.user_id);
        if (existing) Object.assign(existing, body);
        else devices.push(body as unknown as Device);
        return new Response(null, { status: 201 });
      }
      if (method === "GET") return reply(devices.filter((row) =>
        (url.searchParams.has("user_id") ? row.user_id === eq("user_id") : row.token_hash === eq("token_hash"))
      ).map(({ device_name, last_seen_at, user_id }) => ({ device_name, last_seen_at, user_id })));
      if (method === "PATCH") {
        const row = devices.find((item) => item.token_hash === eq("token_hash"));
        if (row) Object.assign(row, body);
        return new Response(null, { status: 204 });
      }
      if (method === "DELETE") {
        devices = devices.filter((row) => row.user_id !== eq("user_id"));
        return new Response(null, { status: 204 });
      }
    }

    if (table === "mochy_presence") {
      if (method === "GET") return reply(presence.filter((row) => row.user_id === eq("user_id")));
      if (method === "POST") {
        const existing = presence.find((row) => row.user_id === body.user_id);
        if (existing) Object.assign(existing, body);
        else presence.push(body as unknown as Presence);
        return new Response(null, { status: 201 });
      }
      if (method === "DELETE") {
        presence = presence.filter((row) => row.user_id !== eq("user_id"));
        return new Response(null, { status: 204 });
      }
    }

    return reply({ message: `unmocked ${method} ${table}` }, 500);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("Mochy Rich Presence pairing and publishing", () => {
  it("requires a signed-in MIZAKI account to create a pairing code", async () => {
    const response = await call("/api/mochy/pairing", "POST", undefined, "wrong-token");
    assert.equal(response.status, 401);
  });

  it("pairs a companion with a one-time code and stores only token hashes", async () => {
    const pairingResponse = await call("/api/mochy/pairing", "POST", {});
    assert.equal(pairingResponse.status, 200);
    const pairing = await pairingResponse.json() as { code: string; expiresAt: string };
    assert.match(pairing.code, /^[A-HJ-NP-Z2-9]{12}$/);
    assert.ok(new Date(pairing.expiresAt).getTime() > Date.now());
    assert.equal(pairings[0].code_hash.includes(pairing.code), false);
    assert.equal(settings[0].enabled, false);
    assert.equal(settings[0].visibility, "friends");

    const exchange = await worker.fetch(new Request("https://mizaki.test/api/mochy/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: pairing.code, deviceName: "Android phone" }),
    }), {
      ASSETS: { fetch: async () => new Response("asset") },
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: "service-secret",
    }, ctx);
    assert.equal(exchange.status, 200, await exchange.clone().text());
    const exchanged = await exchange.json() as { bridgeToken: string; success: boolean };
    assert.equal(exchanged.success, true);
    assert.ok(exchanged.bridgeToken.length >= 40);
    assert.equal(devices.length, 1);
    assert.notEqual(devices[0].token_hash, exchanged.bridgeToken);
    assert.equal(devices[0].device_name, "Android phone");
    assert.ok(pairings[0].consumed_at);

    const replay = await worker.fetch(new Request("https://mizaki.test/api/mochy/exchange", {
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

  it("publishes only after the account opts in and clears when sharing is disabled", async () => {
    sharedSettings.push({ user_id: USER_ID, enabled: true, visibility: "friends" });
    const pairingResponse = await call("/api/mochy/pairing", "POST", {});
    const { code } = await pairingResponse.json() as { code: string };
    const exchange = await worker.fetch(new Request("https://mizaki.test/api/mochy/exchange", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    }), {
      ASSETS: { fetch: async () => new Response("asset") },
      SUPABASE_URL,
      SUPABASE_SECRET_KEY: "service-secret",
    }, ctx);
    assert.equal(exchange.status, 200, await exchange.clone().text());
    const { bridgeToken } = await exchange.json() as { bridgeToken: string };

    const payload = {
      title: "Test song",
      artist: "Test artist",
      album: "Test album",
      playbackState: "playing",
      durationMs: 185000,
      positionMs: 12000,
    };
    const off = await call("/api/mochy/presence", "PUT", payload, bridgeToken);
    assert.equal(off.status, 200);
    assert.deepEqual(await off.json(), { accepted: false, reason: "sharing_disabled" });
    assert.equal(presence.length, 0);

    const enabled = await call("/api/mochy/settings", "PUT", { enabled: true, visibility: "friends" });
    assert.equal(enabled.status, 200);
    const published = await call("/api/mochy/presence", "PUT", payload, bridgeToken);
    assert.equal(published.status, 200);
    assert.equal(presence[0].track_title, "Test song");
    assert.equal(presence[0].playback_state, "playing");
    assert.equal(sharedActivities.length, 1);
    assert.equal(sharedActivities[0].source_key, "mochy");
    assert.equal(sharedActivities[0].app_name, "Mochy Music");
    assert.ok(new Date(presence[0].expires_at).getTime() > Date.now());

    const diagnostic = await call("/api/mochy/settings");
    assert.equal(diagnostic.status, 200);
    const diagnosticBody = await diagnostic.json() as {
      presence?: { trackTitle?: string; playbackState?: string; expiresAt?: string };
    };
    assert.equal(diagnosticBody.presence?.trackTitle, "Test song");
    assert.equal(diagnosticBody.presence?.playbackState, "playing");
    assert.ok(diagnosticBody.presence?.expiresAt);

    const disabled = await call("/api/mochy/settings", "PUT", { enabled: false, visibility: "nobody" });
    assert.equal(disabled.status, 200);
    assert.equal(presence.length, 0);
    assert.equal(sharedActivities.length, 0);
  });

  it("accepts signed-in Android media-session updates without a pairing code", async () => {
    sharedSettings.push({ user_id: USER_ID, enabled: true, visibility: "friends" });
    const response = await call("/api/mochy/native", "PUT", {
      sourceApp: "YouTube Music",
      sourcePackage: "com.google.android.apps.youtube.music",
      title: "Sample track",
      artist: "Sample artist",
      album: "Sample album",
      playbackState: "playing",
      durationMs: 210000,
      positionMs: 42000,
      artworkUrl: "https://cdn.example.test/cover.jpg",
    });
    assert.equal(response.status, 200, await response.clone().text());
    const result = await response.json() as { accepted: boolean; expiresAt: string };
    assert.equal(result.accepted, true);
    assert.ok(new Date(result.expiresAt).getTime() > Date.now());
    assert.equal(devices.length, 0);
    assert.equal(pairings.length, 0);
    assert.equal(presence[0].source_app, "YouTube Music");
    assert.equal(presence[0].source_package, "com.google.android.apps.youtube.music");
    assert.equal(presence[0].track_title, "Sample track");
    assert.equal(sharedActivities[0].app_name, "YouTube Music");
  });

  it("rejects invalid visibility and revokes the linked companion", async () => {
    assert.equal((await call("/api/mochy/settings", "PUT", { enabled: true, visibility: "public" })).status, 400);
    await call("/api/mochy/pairing", "POST", {});
    const pairing = pairings[0];
    assert.ok(pairing);

    const response = await call("/api/mochy/connection", "DELETE");
    assert.equal(response.status, 200);
    assert.equal(devices.length, 0);
    assert.equal(settings[0].enabled, false);
  });
});
