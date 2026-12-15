import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.ts";
import { resetRateLimits } from "../lib/ratelimit.ts";

const SUPABASE_URL = "https://example.supabase.co";
const MEMBER_ID = "member-1";
const TOKEN = "member-token";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const ctx = { waitUntil: () => undefined };

type FakeOptions = {
  authOk?: boolean;
  uploadStatus?: number;
  profileStatus?: number;
};

type SeenCall = { method: string; url: string; headers: Headers; body?: string | Uint8Array };

let restore: () => void = () => undefined;
let calls: SeenCall[] = [];
let options: FakeOptions = {};

function installFakeFetch(next: FakeOptions = {}): void {
  options = next;
  calls = [];
  const original = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    const body = init?.body;
    calls.push({ method, url, headers, body: typeof body === "string" ? body : body instanceof Uint8Array ? body : undefined });

    if (url === SUPABASE_URL + "/auth/v1/user") {
      return options.authOk === false
        ? Response.json({ message: "bad token" }, { status: 401 })
        : Response.json({ id: MEMBER_ID });
    }

    if (url.startsWith(SUPABASE_URL + "/storage/v1/object/profile-media/")) {
      if (method === "POST") return new Response(null, { status: options.uploadStatus ?? 200 });
      if (method === "DELETE") return new Response(null, { status: 200 });
    }

    if (url.startsWith(SUPABASE_URL + "/rest/v1/profiles?") && method === "PATCH") {
      return new Response(null, { status: options.profileStatus ?? 204 });
    }

    return Response.json({ message: "unmocked " + method + " " + url }, { status: 500 });
  }) as typeof fetch;

  restore = () => { globalThis.fetch = original; };
}

function env() {
  return {
    ASSETS: { fetch: async () => new Response("asset") },
    SUPABASE_URL,
    SUPABASE_SECRET_KEY: "server-secret",
    ROBLOX_API_KEY: "roblox-key",
  };
}

async function upload(mediaType: "avatar" | "banner" = "avatar", bytes: Uint8Array = PNG, mime = "image/png") {
  const form = new FormData();
  form.set("mediaType", mediaType);
  form.set("file", new Blob([bytes], { type: mime }), "profile." + (mime === "image/png" ? "png" : "bin"));
  return worker.fetch(new Request("https://mizaki.test/api/profile/media", {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN },
    body: form,
  }), env(), ctx);
}

describe("immediate profile media publishing", () => {
  beforeEach(() => {
    resetRateLimits();
    installFakeFetch();
  });
  afterEach(() => restore());

  it("publishes an avatar to the public bucket and updates only avatar_url", async () => {
    const response = await upload("avatar");
    assert.equal(response.status, 200);
    const result = await response.json() as { success: boolean; status: string; mediaType: string; url: string };
    assert.equal(result.success, true);
    assert.equal(result.status, "published");
    assert.equal(result.mediaType, "avatar");
    assert.ok(result.url.startsWith(SUPABASE_URL + "/storage/v1/object/public/profile-media/" + MEMBER_ID + "/avatar-"));

    const storage = calls.find((call) => call.url.includes("/storage/v1/object/profile-media/") && call.method === "POST");
    assert.ok(storage);
    assert.equal(storage.headers.get("content-type"), "image/png");
    assert.equal(storage.headers.get("apikey"), "server-secret");
    // Members have no insert policy on storage.objects (migration 20261208180000 dropped it), so a request that
    // forwards the member's JWT is refused by Storage. The Worker has already authenticated the member and fixed the
    // path to their own folder, so it uploads with the service credential. The member token is never forwarded.
    assert.equal(storage.headers.get("authorization"), "Bearer server-secret");
    assert.notEqual(storage.headers.get("authorization"), "Bearer " + TOKEN);
    assert.ok(storage.url.includes(MEMBER_ID + "/avatar-"));

    const profile = calls.find((call) => call.url.includes("/rest/v1/profiles?") && call.method === "PATCH");
    assert.ok(profile);
    assert.deepEqual(JSON.parse(profile.body as string), { avatar_url: result.url });
    assert.equal(calls.some((call) => call.url.includes("profile_media_reviews")), false);
  });

  it("publishes a banner with the banner_url column", async () => {
    const response = await upload("banner");
    assert.equal(response.status, 200);
    const result = await response.json() as { url: string; status: string };
    assert.equal(result.status, "published");
    const profile = calls.find((call) => call.url.includes("/rest/v1/profiles?") && call.method === "PATCH");
    assert.deepEqual(JSON.parse(profile?.body as string), { banner_url: result.url });
    assert.ok(result.url.includes("/" + MEMBER_ID + "/banner-"));
  });

  it("rejects an image whose signature does not match its MIME type", async () => {
    const response = await upload("avatar", new TextEncoder().encode("not an image"));
    assert.equal(response.status, 400);
    assert.equal(calls.some((call) => call.url.includes("/storage/v1/object/profile-media/")), false);
  });

  it("requires authentication before receiving an image", async () => {
    options = { authOk: false };
    calls = [];
    const response = await upload();
    assert.equal(response.status, 401);
    assert.equal(calls.some((call) => call.url.includes("/storage/v1/object/profile-media/")), false);
  });

  it("does not update the profile when public storage rejects the upload", async () => {
    options = { uploadStatus: 500 };
    calls = [];
    const response = await upload();
    assert.equal(response.status, 502);
    assert.equal(calls.some((call) => call.url.includes("/rest/v1/profiles?")), false);
  });

  it("never forwards the member token to Storage, on upload or on cleanup", async () => {
    options = { profileStatus: 500 };
    calls = [];
    await upload();
    const storageCalls = calls.filter((call) => call.url.includes("/storage/v1/object/profile-media/"));
    assert.equal(storageCalls.length, 2);
    for (const call of storageCalls) assert.equal(call.headers.get("authorization"), "Bearer server-secret");
  });

  it("matches the database: no migration gives members insert access to the profile-media bucket", () => {
    // If a later migration restores member uploads, this test should be revisited together with uploadProfileMedia.
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      .map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
    const lastDrop = sql.lastIndexOf('drop policy if exists "MIZAKI media upload own"');
    const lastCreate = sql.lastIndexOf('create policy "MIZAKI media upload own"');
    assert.ok(lastDrop > lastCreate, "the member upload policy is dropped after it is created");
  });

  it("deletes the uploaded object if attaching it to the profile fails", async () => {
    options = { profileStatus: 500 };
    calls = [];
    const response = await upload();
    assert.equal(response.status, 500);
    assert.ok(calls.some((call) => call.url.includes("/storage/v1/object/profile-media/") && call.method === "POST"));
    assert.ok(calls.some((call) => call.url.includes("/storage/v1/object/profile-media/") && call.method === "DELETE"));
  });
});
