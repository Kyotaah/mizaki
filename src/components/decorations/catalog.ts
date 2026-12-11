/**
 * The decoration catalogue: names, kinds and fallback prices.
 *
 * Pure data with no React in it, so tests can read it. The ids and prices must
 * match the seed rows in supabase/migrations/20261206120000_rozaki_and_decorations.sql
 * (a test checks this). The database is the source of truth for real prices.
 */

export type DecorationKind = "static" | "animated";

export type DecorationInfo = {
  id: string;
  /** The decoration's main colour. Tints the profile around it. Any CSS colour. */
  tone: string;
  name: string;
  kind: DecorationKind;
  blurb: string;
  /** Price used when the shop cannot reach the database (preview mode). The real price lives in the database. */
  price: number;
};

import { EXTRA_SPECS } from "./catalog-extra.ts";

const FIRST_COLLECTION: DecorationInfo[] = [
  { id: "halo-ring", tone: "#ffc83d", name: "Angel Halo", kind: "static", price: 150, blurb: "A golden halo floats above you, inside a thin gold ring." },
  { id: "stud-ring", tone: "#4db3ff", name: "Brick Ring", kind: "static", price: 200, blurb: "A baseplate ring with twelve toy-brick studs." },
  { id: "tick-bezel", tone: "#9fb0d6", name: "Chrono Bezel", kind: "static", price: 200, blurb: "A brushed-steel watch ring with a ruby marker." },
  { id: "laurel", tone: "#f0b52e", name: "Gold Laurel", kind: "static", price: 300, blurb: "A winner's wreath in gold, tied with a red ribbon." },
  { id: "petal-bloom", tone: "#ff8fba", name: "Petal Bloom", kind: "static", price: 300, blurb: "Two layers of petals open around you." },
  { id: "cat-ears", tone: "#ff9a4d", name: "Cat Ears", kind: "static", price: 350, blurb: "Ginger ears with a soft pink inside." },
  { id: "mizaki-stars", tone: "var(--accent)", name: "Mizaki Stars", kind: "static", price: 400, blurb: "Our signature: a ring of glowing four-point stars in your accent colour." },
  { id: "feather-wings", tone: "#8fb2ff", name: "Angel Wings", kind: "static", price: 450, blurb: "Three tiers of white feathers, spread wide." },
  { id: "regal-crown", tone: "#f5c231", name: "Regal Crown", kind: "static", price: 500, blurb: "A gold crown with a velvet crest, pearls and jewels." },
  { id: "ember-horns", tone: "#ff5a36", name: "Ember Horns", kind: "static", price: 500, blurb: "Curved horns that glow from base to tip." },
  { id: "crystal-crown", tone: "#91d8ff", name: "Crystal Crown", kind: "static", price: 550, blurb: "Faceted icy-blue points with a bright prism at the centre." },
  { id: "cloud-puffs", tone: "#8ac9ff", name: "Cloud Puffs", kind: "static", price: 650, blurb: "Soft floating clouds with tiny rain-glass droplets." },
  { id: "pixel-crown", tone: "#8b91ff", name: "Pixel Crown", kind: "static", price: 800, blurb: "A crisp arcade-style crown built from luminous pixels." },
  { id: "constellation-ring", tone: "#9dc8ff", name: "Constellation Ring", kind: "static", price: 950, blurb: "Connected stars map a little universe around your avatar." },
  { id: "ribbon-frame", tone: "#f19ac7", name: "Ribbon Frame", kind: "static", price: 1100, blurb: "A flowing enamel ribbon wraps around your portrait." },

  { id: "orbit-dot", tone: "#78b7ff", name: "Moon Orbit", kind: "animated", price: 600, blurb: "A cratered moon and a small ember circle your photo." },
  { id: "dash-spin", tone: "#35e0a6", name: "Rune Circle", kind: "animated", price: 650, blurb: "A glowing ring of runes turns slowly around you." },
  { id: "pulse-aura", tone: "#b8a2ff", name: "Soul Aura", kind: "animated", price: 700, blurb: "A violet glow breathes and ripples out from your photo." },
  { id: "neon-breathe", tone: "#ff3fd0", name: "Neon Sign", kind: "animated", price: 750, blurb: "Four glass tubes in magenta and cyan, humming softly." },
  { id: "twin-comets", tone: "#ffd166", name: "Twin Comets", kind: "animated", price: 900, blurb: "Two comets chase each other around you." },
  { id: "sparkle-drift", tone: "#ffd23f", name: "Sparkle Drift", kind: "animated", price: 900, blurb: "Four-point stars twinkle as they drift past." },
  { id: "petal-drift", tone: "#ff8fba", name: "Petal Drift", kind: "animated", price: 950, blurb: "Cherry petals tumble in a slow circle." },
  { id: "radar-sweep", tone: "#6dffb0", name: "Cyber Radar", kind: "animated", price: 1000, blurb: "A targeting frame with a green scan that lights up blips." },
  { id: "cog-turn", tone: "#8a96b2", name: "Cogwork", kind: "animated", price: 1000, blurb: "A steel gear turns around your photo." },
  { id: "prism-spin", tone: "#8a6bff", name: "Prism Spin", kind: "animated", price: 1200, blurb: "A full-spectrum ring that never stops turning." },
  { id: "frost-shards", tone: "#7fdcff", name: "Frost Shards", kind: "animated", price: 1200, blurb: "Ice crystals shimmer around you." },
  { id: "ember-rise", tone: "#ff8a3d", name: "Ember Rise", kind: "animated", price: 1300, blurb: "Sparks float up from a warm glow." },
  { id: "bubble-float", tone: "#5cc8ff", name: "Bubble Float", kind: "animated", price: 1300, blurb: "Glassy bubbles drift upward." },
  { id: "saturn-ring", tone: "#ffd27a", name: "Saturn Ring", kind: "animated", price: 1500, blurb: "A tilted gold ring with a moon that passes in front, then behind." },
  { id: "lightning-arc", tone: "#ffe14d", name: "Lightning Arc", kind: "animated", price: 1500, blurb: "Bolts crackle around you." },
  { id: "glitch-frame", tone: "#ff4fd8", name: "Glitch Frame", kind: "animated", price: 1600, blurb: "A cyan and magenta frame that tears, then snaps back." },
  { id: "aurora-veil", tone: "#3fe0b0", name: "Aurora Veil", kind: "animated", price: 1800, blurb: "Northern-light ribbons drift around you." },
  { id: "flame-ring", tone: "#ff7a1f", name: "Flame Ring", kind: "animated", price: 1900, blurb: "A ring of fire that never sits still." },
  { id: "vortex", tone: "#6a8bff", name: "Vortex", kind: "animated", price: 2200, blurb: "Spiral arms pull around your photo." },
  { id: "eclipse", tone: "#ffcf5a", name: "Eclipse", kind: "animated", price: 2500, blurb: "A golden corona with a diamond that circles." },
  { id: "koi-orbit", tone: "#7ed5e7", name: "Koi Orbit", kind: "animated", price: 2600, blurb: "Two little koi glide around a calm, shimmering orbit." },
  { id: "blossom-rain", tone: "#f28bbd", name: "Blossom Rain", kind: "animated", price: 2800, blurb: "Cherry-blossom petals drift and turn around your avatar." },
  { id: "holo-shield", tone: "#5af3ff", name: "Holo Shield", kind: "animated", price: 3000, blurb: "A translucent holographic crest scans with a soft pulse." },
  { id: "starforge", tone: "#f3bd69", name: "Starforge", kind: "animated", price: 3300, blurb: "Golden star shards orbit a bright forged spark." },
  { id: "spectral-wings", tone: "#79dfff", name: "Spectral Wings", kind: "animated", price: 3600, blurb: "Layered luminous wings shimmer softly behind your avatar." },
];

const SECOND_COLLECTION: DecorationInfo[] = EXTRA_SPECS.map(({ id, tone, name, kind, blurb, price }) => ({ id, tone, name, kind, blurb, price }));

/**
 * In shop order: still decorations first, then animated, cheapest first in each.
 * The database numbers `sort_order` the same way (see 20261209100000_more_decorations.sql);
 * equal prices keep the order they were written in.
 */
export const DECORATIONS: DecorationInfo[] = [...FIRST_COLLECTION, ...SECOND_COLLECTION]
  .map((item, index) => ({ item, index }))
  .sort((a, b) => (a.item.kind === b.item.kind ? 0 : a.item.kind === "static" ? -1 : 1) || a.item.price - b.item.price || a.index - b.index)
  .map(({ item }) => item);

export function decorationInfo(id: string | null | undefined): DecorationInfo | undefined {
  return id ? DECORATIONS.find((item) => item.id === id) : undefined;
}
