import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { scanRobloxBadges } from "../routes/badgeCollection.ts";
import { makeEnv, SUPABASE_URL } from "./fakes.ts";

const MEMBER = "11111111-1111-4111-8111-111111111111";

type World = {
  pages: number;
  pageSize: number;
  rows: Map<number, Record<string, unknown>>;
  scan: Record<string, unknown> | null;
  inventoryTokens: (string | null)[];
  calls: string[];
  emptyFinalToken?: boolean;
};

function install(world: World) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || "GET").toUpperCase();
    world.calls.push(`${method} ${url}`);

    if (url === `${SUPABASE_URL}/auth/v1/user`) {
      return new Response(JSON.stringify({ id: MEMBER }), { status: 200 });
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/profiles`)) {
      return new Response(JSON.stringify([{ roblox_user_id: 555 }]), { status: 200 });
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/roblox_badge_scans`)) {
      if (method === "GET") {
        return new Response(JSON.stringify(world.scan ? [world.scan] : []), { status: 200 });
      }
      if (method === "POST") {
        world.scan = JSON.parse(String(init?.body));
        return new Response(null, { status: 201 });
      }
    }

    if (url.startsWith(`${SUPABASE_URL}/rest/v1/roblox_game_badges`)) {
      const query = new URL(url).searchParams;
      if (method === "DELETE") {
        world.rows.clear();
        return new Response(null, { status: 204 });
      }
      if (method === "GET") {
        const ids = query.get("badge_id");
        if (ids?.startsWith("in.(")) {
          const requested = ids.slice(4, -1).split(",").map(Number);
          return new Response(JSON.stringify(requested.filter((id) => world.rows.has(id)).map((badge_id) => ({ badge_id }))), { status: 200 });
        }
        if (query.get("detail_status") === "eq.pending") {
          const limit = Number(query.get("limit") || 1);
          const pending = [...world.rows.values()].filter((row) => row.detail_status === "pending").slice(0, limit);
          return new Response(JSON.stringify(pending.map((row) => ({
            badge_id: row.badge_id,
            awarded_at: row.awarded_at,
          }))), { status: 200 });
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (method === "POST") {
        const incoming = JSON.parse(String(init?.body)) as Record<string, unknown>[];
        for (const row of incoming) {
          const id = Number(row.badge_id);
          const prior = world.rows.get(id) ?? {};
          world.rows.set(id, { ...prior, ...row });
        }
        return new Response(null, { status: 201 });
      }
    }

    const inventoryMatch = url.match(/^https:\/\/apis\.roblox\.com\/cloud\/v2\/users\/555\/inventory-items/);
    if (inventoryMatch) {
      const pageToken = new URL(url).searchParams.get("pageToken");
      world.inventoryTokens.push(pageToken);
      const page = pageToken ? Number(pageToken) : 0;
      const isLast = page >= world.pages - 1;
      const size = isLast ? world.pageSize : world.pageSize;
      const inventoryItems = Array.from({ length: size }, (_, index) => ({
        addTime: new Date(Date.UTC(2026, 0, 1) + (page * world.pageSize + index) * 60_000).toISOString(),
        badgeDetails: { badgeId: String(10_000 + page * world.pageSize + index) },
      }));
      const nextPageToken = isLast
        ? (world.emptyFinalToken ? "still-a-token" : null)
        : String(page + 1);
      return new Response(JSON.stringify({ inventoryItems, nextPageToken }), { status: 200 });
    }

    const detailMatch = url.match(/^https:\/\/badges\.roblox\.com\/v1\/badges\/(\d+)$/);
    if (detailMatch) {
      const id = Number(detailMatch[1]);
      return new Response(JSON.stringify({
        id,
        name: `Badge ${id}`,
        description: "Test badge",
        awardingUniverse: { id: 700, name: "Test Experience", rootPlaceId: 701 },
        statistics: { winRatePercentage: 2.5 },
      }), { status: 200 });
    }

    const thumbnailMatch = url.match(/^https:\/\/thumbnails\.roblox\.com\/v1\/(badges|games)\/icons\?/);
    if (thumbnailMatch) {
      const query = new URL(url).searchParams;
      const ids = (query.get(thumbnailMatch[1] === "badges" ? "badgeIds" : "universeIds") || "")
        .split(",").filter(Boolean).map(Number);
      return new Response(JSON.stringify({
        data: ids.map((targetId) => ({
          targetId,
          state: "Completed",
          imageUrl: `https://tr.rbxcdn.com/${thumbnailMatch[1]}-${targetId}.png`,
        })),
      }), { status: 200 });
    }

    return new Response(JSON.stringify({ message: `Unmocked: ${url}` }), { status: 500 });
  }) as typeof fetch;
  return () => { globalThis.fetch = original; };
}

async function runScan() {
  return scanRobloxBadges(
    new Request("https://mizaki.test/api/roblox/badges/scan", {
      method: "POST",
      headers: { Authorization: "Bearer test-token" },
    }),
    makeEnv()
  );
}

function world(pages = 6, pageSize = 2): World {
  return {
    pages,
    pageSize,
    rows: new Map(),
    scan: null,
    inventoryTokens: [],
    calls: [],
  };
}

describe("POST /api/roblox/badges/scan", () => {
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
  });

  it("resumes from the saved cursor and indexes every page", async () => {
    const state = world(6, 2);
    restore = install(state);

    const first = await runScan();
    assert.equal(first.status, 200);
    const firstBody = await first.json() as {
      complete: boolean;
      inventoryComplete: boolean;
      scannedCount: number;
      processedBadges: { id: number; gameName: string | null }[];
    };
    assert.equal(firstBody.inventoryComplete, false);
    assert.equal(firstBody.complete, false);
    assert.equal(firstBody.scannedCount, 8);
    assert.equal(firstBody.processedBadges.length, 8);
    assert.equal(state.scan?.next_page_token, "4");

    const second = await runScan();
    assert.equal(second.status, 200);
    const secondBody = await second.json() as {
      complete: boolean;
      inventoryComplete: boolean;
      detailsComplete: boolean;
      scannedCount: number;
      processedBadges: { id: number; gameName: string | null; winRatePercentage: number | null }[];
    };
    assert.equal(secondBody.inventoryComplete, true);
    assert.equal(secondBody.detailsComplete, true);
    assert.equal(secondBody.complete, true);
    assert.equal(secondBody.scannedCount, 12);
    assert.equal(secondBody.processedBadges.length, 4);
    assert.ok(secondBody.processedBadges.every((badge) => badge.gameName === "Test Experience"));
    assert.ok(secondBody.processedBadges.every((badge) => badge.winRatePercentage === 2.5));
    assert.equal(state.rows.size, 12);
    assert.equal([...state.rows.values()].every((row) => row.detail_status === "ready"), true);
    assert.deepEqual(state.inventoryTokens, [null, "1", "2", "3", "4", "5"]);
    assert.ok(state.calls.filter((call) => call.startsWith("GET https://badges.roblox.com/")).length <= 24);
  });

  it("stops on an empty final inventory page even when Roblox still sends a token", async () => {
    const state = world(2, 2);
    state.emptyFinalToken = true;
    const original = install(state);
    restore = original;

    // Page zero is populated; the mocked final page is empty but retains an opaque next token.
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("https://apis.roblox.com/cloud/v2/users/555/inventory-items")) {
        const page = new URL(url).searchParams.get("pageToken");
        if (page === "1") {
          state.inventoryTokens.push(page);
          return new Response(JSON.stringify({ inventoryItems: [], nextPageToken: "still-a-token" }), { status: 200 });
        }
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const response = await runScan();
    const body = await response.json() as { complete: boolean; inventoryComplete: boolean; scannedCount: number };
    assert.equal(response.status, 200);
    assert.equal(body.inventoryComplete, true);
    assert.equal(body.complete, true);
    assert.equal(body.scannedCount, 2);
  });
});
