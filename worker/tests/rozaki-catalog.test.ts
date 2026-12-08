import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DECORATIONS } from "../../src/components/decorations/catalog.ts";

/**
 * The shop catalogue lives in three places: the database seed (the real prices),
 * the catalogue file the app falls back to, and the artwork. They must agree,
 * or a member could buy something that draws nothing.
 */

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const migration = read("supabase/migrations/20261206120000_rozaki_and_decorations.sql");
const expandedMigration = read("supabase/migrations/20261208190000_profile_studio_decorations.sql");

type Seed = { id: string; kind: string; price: number; sort: number };

function seedRows(): Seed[] {
  const seedSource = migration + "\n" + expandedMigration;
  const blocks = seedSource.match(/insert into public\\.decorations[\\s\\S]*?on conflict \\(id\\) do nothing;/gi) || [];
  const rows = blocks.flatMap((block) =>
    [...block.matchAll(/\\(\\s*'([a-z0-9-]+)'\\s*,\\s*'(static|animated)'\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*\\)/g)].map((match) => ({
      id: match[1],
      kind: match[2],
      price: Number(match[3]),
      sort: Number(match[4]),
    }))
  );
  return rows
    .map((row) => ({ ...row, sort: row.kind === "animated" && row.sort <= 30 ? row.sort + 5 : row.sort }))
    .sort((a, b) => a.sort - b.sort);
}

function artIds(file: string, exportName: string): string[] {
  const source = read(`src/components/decorations/${file}`);
  const start = source.indexOf(`const ${exportName}`);
  const body = source.slice(source.indexOf("{", start), source.indexOf("};", start));
  return [...body.matchAll(/^\s*(?:"([a-z0-9-]+)"|([a-zA-Z0-9]+))\s*(?::|,)/gm)].map((match) => match[1] ?? match[2]);
}

describe("decoration catalogue", () => {
  const seed = seedRows();

  it("has 15 still and 25 animated decorations", () => {
    assert.equal(seed.filter((row) => row.kind === "static").length, 15);
    assert.equal(seed.filter((row) => row.kind === "animated").length, 25);
    assert.equal(DECORATIONS.length, 40);
  });

  it("matches the database seed id for id, kind and price, in the same order", () => {
    assert.deepEqual(
      DECORATIONS.map(({ id, kind, price }) => ({ id, kind, price })),
      seed.map(({ id, kind, price }) => ({ id, kind, price })),
    );
    assert.deepEqual(seed.map((row) => row.sort), seed.map((_, index) => index + 1));
  });

  it("has unique ids and sensible prices", () => {
    const ids = DECORATIONS.map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const item of DECORATIONS) {
      assert.ok(item.price >= 100 && item.price <= 5000, `${item.id} price ${item.price}`);
      assert.ok(item.name.length > 0 && item.blurb.length > 0, `${item.id} needs a name and a blurb`);
    }
    for (const kind of ["static", "animated"] as const) {
      const prices = DECORATIONS.filter((item) => item.kind === kind).map((item) => item.price);
      assert.deepEqual(prices, [...prices].sort((a, b) => a - b), `${kind} decorations are listed cheapest first`);
    }
  });

  it("has artwork for every decoration and none left over", () => {
    const still = artIds("art-static.tsx", "STATIC_ART");
    const moving = artIds("art-animated.tsx", "RAW_ANIMATED");

    assert.deepEqual(still, DECORATIONS.filter((item) => item.kind === "static").map((item) => item.id));
    assert.deepEqual(moving, DECORATIONS.filter((item) => item.kind === "animated").map((item) => item.id));
  });

  it("gives every decoration a colour for the profile aura", () => {
    for (const item of DECORATIONS) {
      assert.match(item.tone, /^(#[0-9a-f]{6}|var\(--[a-z-]+\))$/i, `${item.id} tone`);
    }
  });

  it("uses no emoji in names or descriptions", () => {
    const emoji = /\p{Extended_Pictographic}/u;
    for (const item of DECORATIONS) {
      assert.equal(emoji.test(item.name + item.blurb), false, `${item.id} contains an emoji`);
    }
  });
});
