import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PROFILE_EFFECTS, layoutParticles, profileEffectInfo, seeded } from "../../src/components/profile-effects/catalog.ts";

const root = new URL("../../", import.meta.url);
const migration = readFileSync(new URL("supabase/migrations/20261209110000_profile_effects.sql", root), "utf8");
const css = readFileSync(new URL("src/styles/profile-effects.css", root), "utf8");

describe("profile effects catalogue", () => {
  const block = migration.slice(migration.indexOf("insert into public.profile_effects"), migration.indexOf("on conflict (id) do nothing;"));
  const seed = [...block.matchAll(/\(\s*'([a-z0-9-]+)'\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g)].map((m) => ({ id: m[1], price: Number(m[2]), sort: Number(m[3]) }));

  it("has at least 18 effects with unique ids and sensible prices", () => {
    assert.ok(PROFILE_EFFECTS.length >= 18);
    assert.equal(new Set(PROFILE_EFFECTS.map((e) => e.id)).size, PROFILE_EFFECTS.length);
    for (const effect of PROFILE_EFFECTS) {
      assert.match(effect.id, /^[a-z0-9-]{2,40}$/);
      assert.ok(effect.price >= 500 && effect.price <= 5000, `${effect.id} price`);
      assert.match(effect.tone, /^#[0-9a-f]{6}$/i);
      assert.ok(effect.name && effect.blurb, `${effect.id} needs a name and a blurb`);
    }
  });

  it("matches the database seed id for id, price and order", () => {
    assert.deepEqual(PROFILE_EFFECTS.map(({ id, price }, index) => ({ id, price, sort: index + 1 })), seed);
  });

  it("is listed cheapest first", () => {
    const prices = PROFILE_EFFECTS.map((e) => e.price);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  });

  it("uses no emoji", () => {
    for (const effect of PROFILE_EFFECTS) assert.equal(/\p{Extended_Pictographic}/u.test(effect.name + effect.blurb), false, effect.id);
  });

  it("has a stylesheet rule for every particle shape, motion and overlay it uses", () => {
    for (const { id, recipe } of PROFILE_EFFECTS) {
      if (recipe.type === "particles") {
        assert.ok(css.includes(`.pfx-${recipe.shape}`), `${id}: no .pfx-${recipe.shape}`);
        assert.ok(css.includes(`.pfx-m-${recipe.motion}`), `${id}: no .pfx-m-${recipe.motion}`);
      }
      if (recipe.type === "overlay") assert.ok(css.includes(`.pfx-o-${recipe.overlay}`), `${id}: no overlay ${recipe.overlay}`);
    }
    assert.ok(css.includes(".pfx-o-flash"));
  });

  it("looks up effects by id and ignores unknown ones", () => {
    assert.equal(profileEffectInfo("snowfall")?.name, "Snowfall");
    assert.equal(profileEffectInfo("nope"), undefined);
    assert.equal(profileEffectInfo(null), undefined);
  });
});

describe("particle layout", () => {
  const snow = PROFILE_EFFECTS.find((e) => e.id === "snowfall")!;
  if (snow.recipe.type !== "particles") throw new Error("snowfall should be particles");
  const recipe = snow.recipe;

  it("always gives the same layout for the same effect", () => {
    assert.deepEqual(layoutParticles("snowfall", recipe), layoutParticles("snowfall", recipe));
    assert.notDeepEqual(layoutParticles("snowfall", recipe), layoutParticles("petal-fall", recipe));
  });

  it("stays inside the card and inside the recipe's ranges", () => {
    const particles = layoutParticles("snowfall", recipe);
    assert.equal(particles.length, recipe.count);
    for (const p of particles) {
      assert.ok(p.x >= 0 && p.x <= 100);
      assert.ok(p.size >= recipe.size[0] && p.size <= recipe.size[1]);
      assert.ok(p.seconds >= recipe.seconds[0] && p.seconds <= recipe.seconds[1]);
      assert.ok(p.delay <= 0 && p.delay >= -p.seconds, "particles start part-way through");
      assert.ok(recipe.colors.includes(p.color));
    }
  });

  it("makes numbers between 0 and 1", () => {
    const random = seeded("x");
    for (let i = 0; i < 200; i++) {
      const value = random();
      assert.ok(value >= 0 && value < 1);
    }
  });
});

describe("profile effects migration", () => {
  it("is write-protected from browsers and checked server-side", () => {
    assert.match(migration, /revoke all privileges on table public\.profile_effects, public\.user_profile_effects from anon, authenticated/);
    assert.match(migration, /grant select on public\.user_profile_effects to authenticated/);
    assert.doesNotMatch(migration, /grant (insert|update|delete)/i);
    assert.match(migration, /You do not own that effect yet/);
    assert.match(migration, /balance >= v_item\.price/);
    assert.match(migration, /revoke all on function public\.buy_profile_effect\(text\) from public, anon/);
  });
});
