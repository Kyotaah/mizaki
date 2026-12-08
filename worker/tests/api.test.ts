import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.ts";
import { memberSearchPath } from "../routes/admin.ts";
import { resetRateLimits } from "../lib/ratelimit.ts";
import { installFakeFetch, makeEnv, newWorld, type FakeWorld } from "./fakes.ts";

const ctx = { waitUntil: () => undefined };
let restore: () => void = () => undefined;

function call(path: string, init: RequestInit = {}, env = makeEnv()) {
  return worker.fetch(new Request(`https://mizaki.test${path}`, init), env, ctx);
}

describe("API routing", () => {
  let world: FakeWorld;

  beforeEach(() => {
    resetRateLimits();
    console.error = () => undefined;
    world = newWorld({
      authUsers: { "admin-token": "admin-1", "member-token": "member-1" },
      admins: { "admin-1": "owner" },
    });
    restore = installFakeFetch(world);
  });

  afterEach(() => restore());

  it("serves the static app for non-API paths", async () => {
    const response = await call("/profile");
    assert.equal(await response.text(), "asset");
  });

  it("reports health without leaking secrets", async () => {
    const response = await call("/api/health");
    const body = (await response.json()) as Record<string, unknown>;
    assert.deepEqual(body, { ok: true, supabase: true, robloxApiKey: true });
  });

  it("no longer exposes the old debug endpoint", async () => {
    const response = await call("/api/debug/config");
    assert.equal(response.status, 404);
  });

  it("returns 404 JSON for unknown API paths", async () => {
    const response = await call("/api/nope");
    assert.equal(response.status, 404);
    assert.match(response.headers.get("content-type") ?? "", /json/);
  });

  it("fails closed when server config is missing", async () => {
    const response = await call("/api/roblox/user?username=Roblox", {}, makeEnv({ SUPABASE_SECRET_KEY: "" }));
    assert.equal(response.status, 500);
  });

  it("returns a lower-bound Roblox game badge count for an alt account", async () => {
    world.inventories[123] = { pages: 2 };
    const response = await call("/api/roblox/badge-count?userId=123");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { available: true, count: 100, hasMore: true });
  });

  it("returns an exact badge count when the first Roblox inventory page is complete", async () => {
    world.inventories[456] = { pages: 1, lastPage: 7 };
    const response = await call("/api/roblox/badge-count?userId=456");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { available: true, count: 7, hasMore: false });
  });

  it("rejects non-admins and unauthenticated callers on admin routes", async () => {
    assert.equal((await call("/api/admin/me")).status, 401);
    const member = await call("/api/admin/me", { headers: { Authorization: "Bearer member-token" } });
    assert.equal(member.status, 403);
    const admin = await call("/api/admin/me", { headers: { Authorization: "Bearer admin-token" } });
    assert.equal(admin.status, 200);
    assert.deepEqual(await admin.json(), { authorized: true, role: "owner" });
  });

  it("answers malformed JSON with 400 instead of crashing", async () => {
    const response = await call("/api/admin/achievements", {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: "{not json",
    });
    assert.equal(response.status, 400);
  });

  it("rejects oversized bodies", async () => {
    const response = await call("/api/admin/achievements", {
      method: "POST",
      headers: { Authorization: "Bearer admin-token", "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "x", pad: "y".repeat(40_000) }),
    });
    assert.equal(response.status, 413);
  });

  it("rate limits repeated verification attempts", async () => {
    let last = 0;
    for (let i = 0; i < 12; i += 1) {
      const response = await call("/api/roblox/verification/start", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.9" },
        body: "{}",
      });
      last = response.status;
    }
    assert.equal(last, 429);
  });

  it("refuses to confirm a verification whose stored code has an invalid format", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/auth/v1/user")) return Response.json({ id: "member-1" });
      if (url.includes("roblox_link_verifications") && (init?.method ?? "GET") === "GET") {
        return Response.json([
          {
            roblox_user_id: 1,
            roblox_username: "x",
            verification_code: "",
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          },
        ]);
      }
      return Response.json({ description: "anything at all" });
    }) as typeof fetch;

    const response = await call("/api/roblox/verification/confirm", {
      method: "POST",
      headers: { Authorization: "Bearer member-token" },
    });
    globalThis.fetch = original;

    assert.equal(response.status, 400);
  });
});

describe("member search query", () => {
  it("sends one valid PostgREST `or` filter", () => {
    const path = memberSearchPath("bob");
    const params = new URLSearchParams(path.split("?")[1]);

    assert.equal(params.get("or"), "(username.ilike.*bob*,display_name.ilike.*bob*)");
    assert.equal(params.get("limit"), "20");
    // The old bug: the "or=" prefix was URL-encoded into a parameter *name*.
    assert.equal([...params.keys()].some((key) => key.includes("=")), false);
  });
});
