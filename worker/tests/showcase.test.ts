import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import worker from "../index.ts";
import { resetRateLimits } from "../lib/ratelimit.ts";
import {
  mergeShowcase,
  parseBadgeDetail,
  parseInventoryBadge,
  parseOfficialBadges,
  safeImageUrl,
  sortNewest,
  type Showcase,
} from "../lib/showcase.ts";
import { OTHER_COOLDOWN_MS } from "../routes/showcase.ts";
import { makeEnv, SUPABASE_URL } from "./fakes.ts";

const ME = "11111111-1111-4111-8111-111111111111";
const FRIEND = "22222222-2222-4222-8222-222222222222";
const NOBODY = "33333333-3333-4333-8333-333333333333";
const ctx = { waitUntil: () => undefined };

// ---------------------------------------------------------------------------
// A small stand-in for Supabase and the Roblox endpoints the showcase reads
// ---------------------------------------------------------------------------

type Saved = { roblox_user_id: number; fetched_at: string; data: unknown };

type Scenario = {
  /** Member id -> linked Roblox id (null when not linked). */
  linked: Record<string, number | null>;
  saved: Record<string, Saved>;
  roblox: {
    user: "fail" | { created: string; hasVerifiedBadge: boolean };
    official: "fail" | unknown;
    /** Pages of badges. Page `p`, item `i` is badge 1000 + p * 100 + i, awarded one hour apart, so the last item is the newest. */
    inventory: "fail" | { pages: number; lastPage?: number };
    /** Make icons come back from a host that is not Roblox's. */
    badIcons?: boolean;
    /** Badge detail lookups answer 401, as they would if Roblox closed that endpoint. */
    detailsClosed?: boolean;
  };
  calls: string[];
  writes: { path: string; body: any }[];
};

const BASE_TIME = Date.UTC(2026, 0, 1);

function scenario(partial: Partial<Scenario["roblox"]> = {}): Scenario {
  return {
    linked: { [ME]: 555, [FRIEND]: 777, [NOBODY]: null },
    saved: {},
    roblox: {
      user: { created: "2019-03-02T10:00:00.000Z", hasVerifiedBadge: true },
      official: [{ id: 1, name: "Administrator", description: "Works at Roblox.", imageUrl: "https://images.rbxcdn.com/admin.png" }],
      inventory: { pages: 1, lastPage: 3 },
      ...partial,
    },
    calls: [],
    writes: [],
  };
}

function ok(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function install(world: Scenario): () => void {
  const original = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || "GET").toUpperCase();
    world.calls.push(`${method} ${url}`);

    if (url === `${SUPABASE_URL}/auth/v1/user`) {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "");
      const id = token === "me" ? ME : token === "friend" ? FRIEND : null;
      return id ? ok({ id }) : ok({ message: "bad token" }, 401);
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/profiles`)) {
      const id = new URL(url).searchParams.get("id")?.replace("eq.", "") ?? "";
      return ok(id in world.linked ? [{ roblox_user_id: world.linked[id] }] : []);
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/roblox_showcase`)) {
      if (method === "POST") {
        const body = JSON.parse(String(init?.body));
        world.writes.push({ path: url, body });
        world.saved[body.user_id] = { roblox_user_id: body.roblox_user_id, fetched_at: body.fetched_at, data: body.data };
        return new Response(null, { status: 201 });
      }
      const id = new URL(url).searchParams.get("user_id")?.replace("eq.", "") ?? "";
      return ok(world.saved[id] ? [world.saved[id]] : []);
    }

    if (/^https:\/\/users\.roblox\.com\/v1\/users\/\d+$/.test(url)) {
      return world.roblox.user === "fail" ? ok({}, 404) : ok(world.roblox.user);
    }

    if (/accountinformation\.roblox\.com\/v1\/users\/\d+\/roblox-badges/.test(url)) {
      return world.roblox.official === "fail" ? ok({}, 404) : ok(world.roblox.official);
    }

    if (/apis\.roblox\.com\/cloud\/v2\/users\/\d+\/inventory-items/.test(url)) {
      const config = world.roblox.inventory;
      if (config === "fail") return ok({ message: "not found" }, 404);
      const page = Number(new URL(url).searchParams.get("pageToken") ?? 0);
      const last = page >= config.pages - 1;
      const size = last && config.lastPage !== undefined ? config.lastPage : 100;
      return ok({
        inventoryItems: Array.from({ length: size }, (_, i) => ({
          path: `users/555/inventory-items/x${page}-${i}`,
          addTime: new Date(BASE_TIME + (page * 100 + i) * 3_600_000).toISOString(),
          badgeDetails: { badgeId: String(1000 + page * 100 + i) },
        })),
        nextPageToken: last ? null : String(page + 1),
      });
    }

    const detail = url.match(/^https:\/\/badges\.roblox\.com\/v1\/badges\/(\d+)$/);
    if (detail) {
      if (world.roblox.detailsClosed) return ok({ errors: [{ code: 0 }] }, 401);
      const id = Number(detail[1]);
      return ok({
        id,
        name: `Badge ${id}`,
        description: `Earned in game ${id % 3}.`,
        awardingUniverse: { id: 5000 + (id % 3), name: `Game ${id % 3}`, rootPlaceId: 9000 + (id % 3) },
        statistics: { winRatePercentage: id % 3 === 0 ? 0.5 : id % 3 === 1 ? 3.5 : 26 },
      });
    }

    const icons = url.match(/^https:\/\/thumbnails\.roblox\.com\/v1\/(badges|games)\/icons\?(?:badgeIds|universeIds)=([\d,]+)/);
    if (icons) {
      const host = world.roblox.badIcons ? "https://evil.example.com" : "https://tr.rbxcdn.com";
      return ok({
        data: icons[2].split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `${host}/${icons[1]}-${id}.png` })),
      });
    }

    return ok({ message: `unmocked ${url}` }, 500);
  }) as typeof fetch;

  return () => {
    globalThis.fetch = original;
  };
}

function refresh(token: string | null, body: unknown = {}, env = makeEnv()) {
  return worker.fetch(
    new Request("https://mizaki.test/api/roblox/showcase/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }),
    env,
    ctx
  );
}

const roblox = (world: Scenario) => world.calls.filter((call) => !call.includes("supabase.co"));

// ---------------------------------------------------------------------------
// Readers
// ---------------------------------------------------------------------------

describe("showcase readers", () => {
  it("only keeps images hosted by Roblox", () => {
    assert.equal(safeImageUrl("https://tr.rbxcdn.com/a.png"), "https://tr.rbxcdn.com/a.png");
    assert.equal(safeImageUrl("https://www.roblox.com/x.png"), "https://www.roblox.com/x.png");
    assert.equal(safeImageUrl("http://tr.rbxcdn.com/a.png"), null);
    assert.equal(safeImageUrl("https://evil.example.com/a.png"), null);
    assert.equal(safeImageUrl("https://rbxcdn.com.evil.example/a.png"), null);
    assert.equal(safeImageUrl("javascript:alert(1)"), null);
    assert.equal(safeImageUrl(42), null);
  });

  it("reads Roblox's own badges whether they come as a list or wrapped in data", () => {
    const entry = { id: 1, name: "Administrator", description: "Works at Roblox.", imageUrl: "https://images.rbxcdn.com/a.png" };
    assert.deepEqual(parseOfficialBadges([entry]), [entry]);
    assert.deepEqual(parseOfficialBadges({ data: [entry] }), [entry]);
    assert.deepEqual(parseOfficialBadges([]), []);
    assert.equal(parseOfficialBadges({ errors: [] }), null);
    assert.equal(parseOfficialBadges("nope"), null);
  });

  it("skips badges with no name and drops unsafe images", () => {
    const badges = parseOfficialBadges([{ id: 2 }, { id: 3, name: "  Veteran\n", imageUrl: "https://evil.example.com/x.png" }, "junk"]);
    assert.deepEqual(badges, [{ id: 3, name: "Veteran", description: "", imageUrl: null }]);
  });

  it("reads inventory items by badge id and date", () => {
    assert.deepEqual(parseInventoryBadge({ addTime: "2026-02-03T04:05:06Z", badgeDetails: { badgeId: "123" } }), {
      badgeId: 123,
      awardedAt: "2026-02-03T04:05:06.000Z",
    });
    assert.deepEqual(parseInventoryBadge({ badgeDetails: { badgeId: 9 } }), { badgeId: 9, awardedAt: null });
    assert.equal(parseInventoryBadge({ badgeDetails: {} }), null);
    assert.equal(parseInventoryBadge({ badgeDetails: { badgeId: "abc" } }), null);
    assert.equal(parseInventoryBadge(null), null);
  });

  it("sorts newest first and keeps undated badges, in order, at the end", () => {
    const sorted = sortNewest([
      { badgeId: 1, awardedAt: null },
      { badgeId: 2, awardedAt: "2026-01-01T00:00:00.000Z" },
      { badgeId: 3, awardedAt: "2026-03-01T00:00:00.000Z" },
      { badgeId: 4, awardedAt: null },
    ]);
    assert.deepEqual(sorted.map((item) => item.badgeId), [3, 2, 1, 4]);
  });

  it("reads a badge's game from its details", () => {
    assert.deepEqual(
      parseBadgeDetail({ name: "Welcome", description: "Hi", awardingUniverse: { id: 5, name: "Tower", rootPlaceId: 6 }, statistics: { winRatePercentage: 2.75 } }),
      { name: "Welcome", description: "Hi", universeId: 5, gameName: "Tower", placeId: 6, winRatePercentage: 2.75 }
    );
    assert.equal(parseBadgeDetail({ description: "no name" }), null);
    assert.equal(parseBadgeDetail({ name: "No stats", statistics: { winRatePercentage: -1 } })?.winRatePercentage, null);
    assert.equal(parseBadgeDetail({ name: "Bad stats", statistics: { winRatePercentage: 101 } })?.winRatePercentage, null);
  });
});

describe("mergeShowcase", () => {
  const before: Showcase = {
    version: 2,
    created: "2019-01-01T00:00:00.000Z",
    verified: true,
    official: [{ id: 1, name: "Administrator", description: "", imageUrl: null }],
    games: { total: 5, complete: true, recent: [] },
    lastGame: { universeId: 1, placeId: 2, name: "Old", iconUrl: null, badgeName: "B", awardedAt: "2026-01-01T00:00:00.000Z" },
  };

  it("keeps what Roblox did not answer this time", () => {
    const merged = mergeShowcase(before, { version: 2, created: null, verified: null, official: null, games: null, lastGame: null });
    assert.deepEqual(merged, before);
  });

  it("takes new answers, including an empty badge list", () => {
    const merged = mergeShowcase(before, {
      version: 2,
      created: "2019-01-01T00:00:00.000Z",
      verified: false,
      official: [],
      games: { total: 9, complete: true, recent: [] },
      lastGame: null,
    });
    assert.equal(merged.verified, false);
    assert.deepEqual(merged.official, []);
    assert.equal(merged.games?.total, 9);
    assert.equal(merged.lastGame, null);
  });
});

// ---------------------------------------------------------------------------
// The refresh route
// ---------------------------------------------------------------------------

describe("POST /api/roblox/showcase/refresh", () => {
  let world: Scenario;
  let restore: () => void = () => undefined;
  const realWarn = console.warn;
  const realError = console.error;

  function start(partial: Partial<Scenario["roblox"]> = {}) {
    world = scenario(partial);
    restore = install(world);
  }

  beforeEach(() => {
    resetRateLimits();
    console.warn = () => undefined;
    console.error = () => undefined;
  });

  afterEach(() => {
    restore();
    console.warn = realWarn;
    console.error = realError;
  });

  it("needs a signed-in member", async () => {
    start();
    assert.equal((await refresh(null)).status, 401);
    assert.equal((await refresh("nobody")).status, 401);
    assert.equal(world.writes.length, 0);
  });

  it("rejects a member id that is not a uuid", async () => {
    start();
    assert.equal((await refresh("me", { userId: "bob; drop table profiles" })).status, 400);
    assert.equal((await refresh("me", { userId: 12 })).status, 400);
  });

  it("says so when no Roblox account is linked", async () => {
    start();
    const response = await refresh("me", { userId: NOBODY });
    assert.equal(response.status, 404);
    assert.equal(roblox(world).length, 0);
  });

  it("saves badges, the last game and account details for the profile to read", async () => {
    start();
    const response = await refresh("me");
    assert.equal(response.status, 200);

    const body = (await response.json()) as { refreshed: boolean; showcase: Showcase };
    assert.equal(body.refreshed, true);

    const { showcase } = body;
    assert.equal(showcase.version, 2);
    assert.equal(showcase.created, "2019-03-02T10:00:00.000Z");
    assert.equal(showcase.verified, true);
    assert.deepEqual(showcase.official?.map((badge) => badge.name), ["Administrator"]);

    // Three badges were earned, one hour apart. The last one is the newest.
    assert.equal(showcase.games?.total, 3);
    assert.equal(showcase.games?.complete, true);
    assert.deepEqual(showcase.games?.recent.map((badge) => badge.id), [1002, 1001, 1000]);
    assert.equal(showcase.games?.recent[0].name, "Badge 1002");
    assert.equal(showcase.games?.recent[0].iconUrl, "https://tr.rbxcdn.com/badges-1002.png");
    assert.equal(showcase.games?.recent[0].winRatePercentage, 0.5);
    assert.equal(showcase.games?.recent[0].gameIconUrl, "https://tr.rbxcdn.com/games-5000.png");
    assert.equal(showcase.games?.recent[0].awardedAt, new Date(BASE_TIME + 2 * 3_600_000).toISOString());

    // The fake awards badge N in game (N % 3), so the newest badge, 1002, was earned in game 0.
    assert.equal(showcase.lastGame?.universeId, 5000 + (1002 % 3));
    assert.equal(showcase.lastGame?.name, `Game ${1002 % 3}`);
    assert.equal(showcase.lastGame?.badgeName, "Badge 1002");
    assert.equal(showcase.lastGame?.iconUrl, `https://tr.rbxcdn.com/games-${5000 + (1002 % 3)}.png`);

    assert.equal(world.writes.length, 1);
    assert.equal(world.writes[0].body.user_id, ME);
    assert.equal(world.writes[0].body.roblox_user_id, 555);
    assert.deepEqual(world.writes[0].body.data, showcase);
  });

  it("does not ask Roblox again inside the cooldown", async () => {
    start();
    await refresh("me");
    const robloxCallsAfterFirst = roblox(world).length;

    const again = (await (await refresh("me")).json()) as { refreshed: boolean; retryAfterSeconds: number; showcase: Showcase | null };
    assert.equal(again.refreshed, false);
    assert.ok(again.retryAfterSeconds > 0 && again.retryAfterSeconds <= 300);
    assert.ok(again.showcase, "the saved copy is handed back");
    assert.equal(roblox(world).length, robloxCallsAfterFirst, "Roblox was not called again");
    assert.equal(world.writes.length, 1);
  });

  it("refreshes again once the cooldown has passed, and does not look up badges it already knows", async () => {
    start();
    await refresh("me");
    world.saved[ME].fetched_at = new Date(Date.now() - 6 * 60 * 1000).toISOString();
    world.calls.length = 0;

    const body = (await (await refresh("me")).json()) as { refreshed: boolean; showcase: Showcase };
    assert.equal(body.refreshed, true);
    assert.equal(world.calls.filter((call) => call.includes("badges.roblox.com/v1/badges/")).length, 0);
    assert.equal(body.showcase.games?.recent[0].name, "Badge 1002", "names are carried over");
  });

  it("lets a signed-in member fill in someone else's stale showcase, but not a fresh one", async () => {
    start();
    const first = (await (await refresh("me", { userId: FRIEND })).json()) as { refreshed: boolean };
    assert.equal(first.refreshed, true);
    assert.equal(world.writes[0].body.user_id, FRIEND);
    assert.equal(world.writes[0].body.roblox_user_id, 777);

    // Ten minutes is long enough for their own refresh but far too soon for a stranger's.
    world.saved[FRIEND].fetched_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const tooSoon = (await (await refresh("me", { userId: FRIEND })).json()) as { refreshed: boolean };
    assert.equal(tooSoon.refreshed, false);

    world.saved[FRIEND].fetched_at = new Date(Date.now() - OTHER_COOLDOWN_MS - 1000).toISOString();
    const stale = (await (await refresh("me", { userId: FRIEND })).json()) as { refreshed: boolean };
    assert.equal(stale.refreshed, true);
  });

  it("immediately rebuilds an older showcase data version", async () => {
    start();
    world.saved[ME] = { roblox_user_id: 555, fetched_at: new Date().toISOString(), data: { version: 1 } };
    const body = (await (await refresh("me")).json()) as { refreshed: boolean; showcase: Showcase };
    assert.equal(body.refreshed, true);
    assert.equal(body.showcase.version, 2);
    assert.equal(world.writes.length, 1);
  });

  it("treats a showcase saved for a previous Roblox account as missing", async () => {
    start();
    world.saved[ME] = { roblox_user_id: 111, fetched_at: new Date().toISOString(), data: { version: 1 } };
    const body = (await (await refresh("me")).json()) as { refreshed: boolean };
    assert.equal(body.refreshed, true);
    assert.equal(world.writes[0].body.roblox_user_id, 555);
  });

  it("still saves the rest when game badges are unavailable", async () => {
    start({ inventory: "fail" });
    const body = (await (await refresh("me")).json()) as { showcase: Showcase };
    assert.equal(body.showcase.games, null);
    assert.equal(body.showcase.lastGame, null);
    assert.equal(body.showcase.verified, true);
    assert.equal(body.showcase.official?.length, 1);
  });

  it("keeps earlier game badges when a later refresh cannot read them", async () => {
    start();
    await refresh("me");
    world.saved[ME].fetched_at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    world.roblox.inventory = "fail";

    const body = (await (await refresh("me")).json()) as { showcase: Showcase };
    assert.equal(body.showcase.games?.total, 3);
    assert.equal(body.showcase.lastGame?.badgeName, "Badge 1002");
  });

  it("shows badges without names when Roblox closes the badge details endpoint", async () => {
    start({ detailsClosed: true });
    const { showcase } = (await (await refresh("me")).json()) as { showcase: Showcase };
    assert.equal(showcase.games?.recent.length, 3);
    assert.equal(showcase.games?.recent[0].name, null);
    assert.equal(showcase.games?.recent[0].iconUrl, "https://tr.rbxcdn.com/badges-1002.png");
    assert.equal(showcase.lastGame, null, "no game is claimed without knowing it");
  });

  it("claims no last game when it could not read every badge", async () => {
    start({ inventory: { pages: 12 } });
    const { showcase } = (await (await refresh("me")).json()) as { showcase: Showcase };
    assert.equal(showcase.games?.complete, false);
    assert.equal(showcase.games?.total, 1000);
    assert.equal(showcase.lastGame, null);
  });

  it("stays inside the free plan's 50 outbound calls, even for a huge inventory", async () => {
    start({ inventory: { pages: 40 } });
    const response = await refresh("me");
    assert.equal(response.status, 200);
    assert.ok(world.calls.length <= 45, `${world.calls.length} outbound calls`);
    const { showcase } = (await response.json()) as { showcase: Showcase };
    assert.equal(showcase.games?.recent.length, 20);
  });

  it("drops icons that are not hosted by Roblox", async () => {
    start({ badIcons: true });
    const { showcase } = (await (await refresh("me")).json()) as { showcase: Showcase };
    assert.equal(showcase.games?.recent[0].iconUrl, null);
    assert.equal(showcase.lastGame?.iconUrl, null);
  });

  it("saves nothing and says so when Roblox answers nothing", async () => {
    start({ user: "fail", official: "fail", inventory: "fail" });
    const response = await refresh("me");
    assert.equal(response.status, 502);
    assert.equal(world.writes.length, 0);
  });

  it("still returns Roblox's own badges when the Open Cloud key is missing", async () => {
    start();
    const response = await refresh("me", {}, makeEnv({ ROBLOX_API_KEY: undefined }));
    const { showcase } = (await response.json()) as { showcase: Showcase };
    assert.equal(showcase.games, null);
    assert.equal(showcase.official?.length, 1);
  });

  it("has its own, tighter rate limit", async () => {
    start();
    let last = 200;
    for (let i = 0; i < 14; i += 1) last = (await refresh("me")).status;
    assert.equal(last, 429);
  });
});
