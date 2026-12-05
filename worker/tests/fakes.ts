/**
 * Test doubles: an in-memory stand-in for Supabase REST + Roblox APIs, installed as global fetch.
 */

export const SUPABASE_URL = "https://example.supabase.co";

export type FakeProfile = { id: string; roblox_user_id: number };

export type FakeWorld = {
  definitions: { id: string; requirement_value: Record<string, unknown> }[];
  profiles: FakeProfile[];
  /** Roblox user id -> number of badge pages (each full page = 100 items; last page given by `lastPage`). */
  inventories: Record<number, { pages: number; lastPage?: number } | "missing">;
  calls: { method: string; url: string; body?: unknown }[];
  progressWrites: unknown[];
  awardWrites: unknown[];
  checkedPatches: string[];
  admins: Record<string, string>;
  authUsers: Record<string, string>;
};

export function newWorld(partial: Partial<FakeWorld> = {}): FakeWorld {
  return {
    definitions: [],
    profiles: [],
    inventories: {},
    calls: [],
    progressWrites: [],
    awardWrites: [],
    checkedPatches: [],
    admins: {},
    authUsers: {},
    ...partial,
  };
}

function reply(data: unknown, status = 200): Response {
  return new Response(data === undefined ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function installFakeFetch(world: FakeWorld): () => void {
  const original = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method || "GET").toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    world.calls.push({ method, url, body });

    // --- Supabase auth ---
    if (url === `${SUPABASE_URL}/auth/v1/user`) {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") || "";
      const id = world.authUsers[token];
      return id ? reply({ id }) : reply({ message: "bad token" }, 401);
    }

    // --- Supabase REST ---
    if (url.startsWith(`${SUPABASE_URL}/rest/v1/`)) {
      const path = url.slice(`${SUPABASE_URL}/rest/v1/`.length);

      if (path.startsWith("achievement_definitions") && method === "GET") {
        return reply(world.definitions);
      }

      if (path.startsWith("achievement_admins") && method === "GET") {
        const userId = new URL(url).searchParams.get("user_id")?.replace("eq.", "") || "";
        const role = world.admins[userId];
        return reply(role ? [{ role }] : []);
      }

      if (path.startsWith("profiles") && method === "GET") {
        const limit = Number(new URL(url).searchParams.get("limit") || 1000);
        return reply(world.profiles.slice(0, limit));
      }

      if (path.startsWith("achievement_progress") && method === "POST") {
        world.progressWrites.push(body);
        return new Response(null, { status: 201 });
      }

      if (path.startsWith("user_achievements") && method === "POST") {
        world.awardWrites.push(body);
        return reply(Array.isArray(body) ? body : [body], 201);
      }

      if (path.startsWith("profiles?id=in.(") && method === "PATCH") {
        const ids = decodeURIComponent(path.slice("profiles?id=in.(".length, path.indexOf(")")))
          .split(",")
          .filter(Boolean);
        world.checkedPatches.push(...ids);
        return new Response(null, { status: 204 });
      }

      if (path.startsWith("profiles") && method === "PATCH") {
        return new Response(null, { status: 204 });
      }

      return reply([]);
    }

    // --- Roblox Open Cloud inventory ---
    const inventory = url.match(/^https:\/\/apis\.roblox\.com\/cloud\/v2\/users\/(\d+)\/inventory-items/);
    if (inventory) {
      const robloxId = Number(inventory[1]);
      const config = world.inventories[robloxId];

      if (!config || config === "missing") return reply({ message: "not found" }, 404);

      const token = new URL(url).searchParams.get("pageToken");
      const pageIndex = token ? Number(token) : 0;
      const isLast = pageIndex >= config.pages - 1;
      const size = isLast && config.lastPage !== undefined ? config.lastPage : 100;

      return reply({
        inventoryItems: Array.from({ length: size }, (_, index) => ({ id: `${pageIndex}-${index}` })),
        nextPageToken: isLast ? null : String(pageIndex + 1),
      });
    }

    return reply({ message: `unmocked ${url}` }, 500);
  }) as typeof fetch;

  return () => {
    globalThis.fetch = original;
  };
}

export function makeEnv(overrides: Record<string, unknown> = {}) {
  return {
    ASSETS: { fetch: async () => new Response("asset", { status: 200 }) },
    SUPABASE_URL,
    SUPABASE_SECRET_KEY: "secret-key",
    ROBLOX_API_KEY: "roblox-key",
    ...overrides,
  };
}
