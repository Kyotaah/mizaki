/**
 * Profile effects: animation that plays across a whole profile card, not just
 * the avatar. Pure data with no React, so tests can read it. The ids and prices
 * must match supabase/migrations/20261209110000_profile_effects.sql (a test
 * checks this). The database is the source of truth for real prices.
 */

export type ParticleShape = "petal" | "flake" | "heart" | "star" | "note" | "leaf" | "coin" | "bubble" | "dot" | "confetti" | "streak" | "bit" | "ember";
export type Motion = "fall" | "rise" | "twinkle" | "diagonal";

export type EffectRecipe =
  | { type: "particles"; shape: ParticleShape; motion: Motion; count: number; colors: string[]; size: [number, number]; seconds: [number, number]; sway?: number }
  | { type: "overlay"; overlay: "aurora" | "neon-border" | "fog" | "sunbeam" }
  | { type: "storm" };

export type ProfileEffectInfo = {
  id: string;
  name: string;
  blurb: string;
  /** Main colour, used for the shop tile and the preview glow. */
  tone: string;
  price: number;
  recipe: EffectRecipe;
};

/** In shop order: cheapest first, equal prices in the order written. */
const RAW: ProfileEffectInfo[] = [
  { id: "bubbles", name: "Bubbles", tone: "#5cc8ff", price: 900, blurb: "Glassy bubbles float up the card.", recipe: { type: "particles", shape: "bubble", motion: "rise", count: 16, colors: ["#8fe0ff", "#c9f0ff"], size: [8, 22], seconds: [7, 13], sway: 14 } },
  { id: "petal-fall", name: "Falling Petals", tone: "#ff8fba", price: 900, blurb: "Pink petals drift down and turn as they fall.", recipe: { type: "particles", shape: "petal", motion: "fall", count: 18, colors: ["#ffb3d0", "#ff8fba", "#ffd1e3"], size: [8, 14], seconds: [8, 14], sway: 36 } },
  { id: "snowfall", name: "Snowfall", tone: "#bfe9ff", price: 800, blurb: "Soft snow settles over your whole profile.", recipe: { type: "particles", shape: "flake", motion: "fall", count: 26, colors: ["#ffffff", "#dff4ff"], size: [5, 12], seconds: [8, 16], sway: 22 } },
  { id: "autumn-leaves", name: "Autumn Leaves", tone: "#ff9b45", price: 1000, blurb: "Orange and red leaves tumble past.", recipe: { type: "particles", shape: "leaf", motion: "fall", count: 14, colors: ["#ff9b45", "#e8582f", "#f2c14e"], size: [10, 16], seconds: [9, 15], sway: 40 } },
  { id: "confetti", name: "Confetti", tone: "#ff5da8", price: 1000, blurb: "Bright paper confetti, always celebrating.", recipe: { type: "particles", shape: "confetti", motion: "fall", count: 30, colors: ["#ff5da8", "#ffd23f", "#4dd2ff", "#8cf08a", "#b08cff"], size: [5, 9], seconds: [6, 11], sway: 26 } },
  { id: "rainfall", name: "Rainfall", tone: "#7fb2ff", price: 1000, blurb: "A steady, quiet rain.", recipe: { type: "particles", shape: "streak", motion: "fall", count: 34, colors: ["#a9ccff", "#7fb2ff"], size: [10, 20], seconds: [0.9, 1.6], sway: 0 } },
  { id: "fireflies", name: "Fireflies", tone: "#e8ff7a", price: 1100, blurb: "Little lights blink and drift in the dark.", recipe: { type: "particles", shape: "dot", motion: "twinkle", count: 18, colors: ["#e8ff7a", "#9dff3a"], size: [4, 8], seconds: [3, 6] } },
  { id: "love-notes", name: "Love Notes", tone: "#ff6b9a", price: 1100, blurb: "Hearts rise slowly from the bottom.", recipe: { type: "particles", shape: "heart", motion: "rise", count: 14, colors: ["#ff6b9a", "#ff9ec0", "#ffc2d6"], size: [10, 18], seconds: [7, 12], sway: 18 } },
  { id: "rising-embers", name: "Rising Embers", tone: "#ff8a3d", price: 1200, blurb: "Warm sparks float up from the edge.", recipe: { type: "particles", shape: "ember", motion: "rise", count: 24, colors: ["#ffd24a", "#ff9d2e", "#ff5a1f"], size: [3, 8], seconds: [5, 10], sway: 20 } },
  { id: "misty-morning", name: "Misty Morning", tone: "#c9d4ff", price: 1200, blurb: "Slow fog rolls across the card.", recipe: { type: "overlay", overlay: "fog" } },
  { id: "sound-waves", name: "Sound Waves", tone: "#b08cff", price: 1400, blurb: "Music notes float up like a song.", recipe: { type: "particles", shape: "note", motion: "rise", count: 12, colors: ["#b08cff", "#ff9ad1", "#8fd9ff"], size: [12, 20], seconds: [7, 12], sway: 22 } },
  { id: "glitter", name: "Glitter", tone: "#ffd23f", price: 1500, blurb: "Tiny stars sparkle all over.", recipe: { type: "particles", shape: "star", motion: "twinkle", count: 30, colors: ["#ffd23f", "#ffffff", "#ffb3d0", "#8fd9ff"], size: [5, 11], seconds: [2, 4.5] } },
  { id: "code-rain", name: "Code Rain", tone: "#3dff8a", price: 1600, blurb: "Green characters fall in columns.", recipe: { type: "particles", shape: "bit", motion: "fall", count: 24, colors: ["#3dff8a", "#7dffb0", "#1fd16a"], size: [9, 13], seconds: [3, 7], sway: 0 } },
  { id: "sunbeams", name: "Sunbeams", tone: "#ffd27a", price: 1700, blurb: "Warm light rays sweep across the cover.", recipe: { type: "overlay", overlay: "sunbeam" } },
  { id: "coin-shower", name: "Coin Shower", tone: "#f6bb30", price: 1800, blurb: "Rozaki coins rain down.", recipe: { type: "particles", shape: "coin", motion: "fall", count: 14, colors: ["#f6bb30", "#ffd96a"], size: [10, 16], seconds: [6, 10], sway: 24 } },
  { id: "shooting-stars", name: "Shooting Stars", tone: "#9dc8ff", price: 1800, blurb: "Streaks of light cross the night.", recipe: { type: "particles", shape: "streak", motion: "diagonal", count: 7, colors: ["#ffffff", "#9dc8ff"], size: [40, 80], seconds: [2.4, 5] } },
  { id: "aurora-curtain", name: "Aurora Curtain", tone: "#3fe0b0", price: 2000, blurb: "Northern lights ripple behind your profile.", recipe: { type: "overlay", overlay: "aurora" } },
  { id: "neon-edge", name: "Neon Edge", tone: "#ff4fd8", price: 2200, blurb: "A neon line runs around the card edge.", recipe: { type: "overlay", overlay: "neon-border" } },
  { id: "thunderstorm", name: "Thunderstorm", tone: "#8aa0ff", price: 2500, blurb: "Heavy rain with flashes of lightning.", recipe: { type: "storm" } },
];

export const PROFILE_EFFECTS: ProfileEffectInfo[] = RAW
  .map((item, index) => ({ item, index }))
  .sort((a, b) => a.item.price - b.item.price || a.index - b.index)
  .map(({ item }) => item);

export function profileEffectInfo(id: string | null | undefined): ProfileEffectInfo | undefined {
  return id ? PROFILE_EFFECTS.find((item) => item.id === id) : undefined;
}

/** A small, repeatable random number generator, so a profile looks the same on every render. */
export function seeded(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Particle = { x: number; delay: number; seconds: number; size: number; color: string; sway: number; spin: number; top: number };

/** Lays out the particles for one effect. The same id always gives the same layout. */
export function layoutParticles(id: string, recipe: Extract<EffectRecipe, { type: "particles" }>): Particle[] {
  const random = seeded(id);
  const between = (low: number, high: number) => low + random() * (high - low);
  return Array.from({ length: recipe.count }, (_, index) => {
    const seconds = between(recipe.seconds[0], recipe.seconds[1]);
    return {
      x: Math.round(random() * 1000) / 10,
      // Negative delays start every particle part-way through, so the card is never empty on load.
      delay: -Math.round(random() * seconds * 100) / 100,
      seconds: Math.round(seconds * 100) / 100,
      size: Math.round(between(recipe.size[0], recipe.size[1]) * 10) / 10,
      color: recipe.colors[index % recipe.colors.length],
      sway: Math.round(between(-1, 1) * (recipe.sway ?? 0)),
      spin: Math.round(between(-360, 360)),
      top: Math.round(random() * 1000) / 10,
    };
  });
}
