/**
 * The second decoration collection: 54 more, drawn from shared families.
 *
 * Pure data with no React in it. `art-extra.tsx` turns each spec into artwork,
 * and `catalog.ts` turns each one into a shop entry, so a decoration cannot have
 * a name without art or art without a name. The ids and prices must match the
 * seed rows in supabase/migrations/20261209100000_more_decorations.sql, which a
 * test checks.
 */

export type ShapeId =
  | "heart" | "leaf" | "drop" | "diamond" | "clover" | "moon" | "note" | "paw" | "snow"
  | "flower" | "star" | "bolt" | "bat" | "ghost" | "planet" | "coin" | "spark";

export type WearPiece =
  | "bunny" | "fox" | "wolf" | "bear" | "antlers" | "witch" | "party" | "santa"
  | "headphones" | "flowers" | "sprout";

type Base = { id: string; name: string; tone: string; price: number; blurb: string };

export type ExtraSpec = Base & (
  | { kind: "static"; family: "motif"; shape: ShapeId; colors: [string, string]; count: number; scale?: number }
  | { kind: "static"; family: "bezel"; colors: [string, string, string]; gem: string }
  | { kind: "static"; family: "wear"; piece: WearPiece }
  | { kind: "animated"; family: "orbit"; shape: ShapeId; colors: [string, string]; count: number; seconds: number; radius?: number; scale?: number; reverse?: boolean }
  | { kind: "animated"; family: "rise"; shape: ShapeId; colors: [string, string]; count: number; seconds: number; scale?: number }
  | { kind: "animated"; family: "loop"; colors: string[]; seconds: number }
  | { kind: "animated"; family: "pulse"; color: string; seconds: number; heart?: boolean }
  | { kind: "animated"; family: "equalizer"; colors: [string, string]; bars: number; seconds: number }
  | { kind: "animated"; family: "storm" }
);

export const WEAR_PIECES: WearPiece[] = ["bunny", "fox", "wolf", "bear", "antlers", "witch", "party", "santa", "headphones", "flowers", "sprout"];
export const SHAPE_IDS: ShapeId[] = ["heart", "leaf", "drop", "diamond", "clover", "moon", "note", "paw", "snow", "flower", "star", "bolt", "bat", "ghost", "planet", "coin", "spark"];
export const EXTRA_FAMILIES = ["motif", "bezel", "wear", "orbit", "rise", "loop", "pulse", "equalizer", "storm"] as const;

export const EXTRA_SPECS: ExtraSpec[] = [
  // ---- Still: rings of little shapes ----
  { id: "sprout", name: "Little Sprout", kind: "static", family: "wear", piece: "sprout", tone: "#6fe39a", price: 300, blurb: "A tiny seedling grows from the top of your photo." },
  { id: "party-hat", name: "Party Hat", kind: "static", family: "wear", piece: "party", tone: "#ff5da8", price: 350, blurb: "A striped cone with a pom-pom, tilted for the occasion." },
  { id: "heart-garland", name: "Heart Garland", kind: "static", family: "motif", shape: "heart", colors: ["#ff6b9a", "#ff9ec0"], count: 12, tone: "#ff6b9a", price: 350, blurb: "A loop of little hearts in two shades of pink." },
  { id: "leaf-wreath", name: "Leaf Wreath", kind: "static", family: "motif", shape: "leaf", colors: ["#58d68d", "#2fb86b"], count: 14, tone: "#58d68d", price: 400, blurb: "Fresh green leaves, each with its own vein." },
  { id: "paw-trail", name: "Paw Trail", kind: "static", family: "motif", shape: "paw", colors: ["#ffb26b", "#ff8f3d"], count: 10, tone: "#ffb26b", price: 400, blurb: "Little paw prints walk around your photo." },
  { id: "bear-ears", name: "Bear Ears", kind: "static", family: "wear", piece: "bear", tone: "#c98f5a", price: 400, blurb: "Round brown ears with a soft tan middle." },
  { id: "dewdrop-ring", name: "Dewdrop Ring", kind: "static", family: "motif", shape: "drop", colors: ["#5cc8ff", "#8fe0ff"], count: 12, tone: "#5cc8ff", price: 450, blurb: "Glassy water drops, strung in a circle." },
  { id: "bunny-ears", name: "Bunny Ears", kind: "static", family: "wear", piece: "bunny", tone: "#ffb6d1", price: 450, blurb: "Tall soft ears with a pink inside." },
  { id: "clover-charm", name: "Clover Charm", kind: "static", family: "motif", shape: "clover", colors: ["#3ecf6a", "#8be28b"], count: 8, scale: 1.1, tone: "#3ecf6a", price: 500, blurb: "Four-leaf clovers for luck." },
  { id: "fox-ears", name: "Fox Ears", kind: "static", family: "wear", piece: "fox", tone: "#ff8f3d", price: 500, blurb: "Pointed orange ears with cream tips." },
  { id: "wolf-ears", name: "Wolf Ears", kind: "static", family: "wear", piece: "wolf", tone: "#9aa6c0", price: 550, blurb: "Silver-grey ears, alert and tall." },
  { id: "note-ring", name: "Melody Ring", kind: "static", family: "motif", shape: "note", colors: ["#ff9ad1", "#c9a2ff"], count: 8, scale: 1.1, tone: "#ff9ad1", price: 550, blurb: "Music notes in pink and lilac." },
  { id: "moonphase-ring", name: "Moon Phases", kind: "static", family: "motif", shape: "moon", colors: ["#c9d4ff", "#e8eeff"], count: 8, tone: "#c9d4ff", price: 600, blurb: "Crescent moons around the night." },
  { id: "antlers", name: "Forest Antlers", kind: "static", family: "wear", piece: "antlers", tone: "#b88a5a", price: 600, blurb: "Branching antlers, drawn with a thick brown line." },
  { id: "snowflake-ring", name: "Snowflake Ring", kind: "static", family: "motif", shape: "snow", colors: ["#bfe9ff", "#ffffff"], count: 10, scale: 1.1, tone: "#bfe9ff", price: 650, blurb: "Crisp snowflakes in white and ice blue." },
  { id: "santa-hat", name: "Santa Hat", kind: "static", family: "wear", piece: "santa", tone: "#ff4d4d", price: 650, blurb: "A red hat with a fluffy white brim." },
  { id: "diamond-chain", name: "Diamond Chain", kind: "static", family: "motif", shape: "diamond", colors: ["#9fe8ff", "#d6f6ff"], count: 12, tone: "#9fe8ff", price: 700, blurb: "Cut diamonds linked all the way around." },
  { id: "volt-ring", name: "Volt Ring", kind: "static", family: "motif", shape: "bolt", colors: ["#ffe14d", "#ffb02e"], count: 10, tone: "#ffe14d", price: 700, blurb: "Lightning bolts, charged and still." },
  { id: "silver-bezel", name: "Silver Bezel", kind: "static", family: "bezel", colors: ["#f3f6ff", "#b8c4dc", "#7e8aa6"], gem: "#8fd1ff", tone: "#c8d2e6", price: 700, blurb: "A polished silver ring with four ice-blue gems." },
  { id: "star-garland", name: "Star Garland", kind: "static", family: "motif", shape: "star", colors: ["#ffd23f", "#ffe98a"], count: 10, tone: "#ffd23f", price: 750, blurb: "A string of five-point gold stars." },
  { id: "blossom-wreath", name: "Blossom Wreath", kind: "static", family: "motif", shape: "flower", colors: ["#ff9ac8", "#ffc4de"], count: 9, scale: 1.15, tone: "#ff9ac8", price: 800, blurb: "Pink blossoms with golden centres." },
  { id: "headphones", name: "Studio Headphones", kind: "static", family: "wear", piece: "headphones", tone: "#6a7cff", price: 800, blurb: "Over-ear cans with a glowing band." },
  { id: "rose-bezel", name: "Rose Gold Bezel", kind: "static", family: "bezel", colors: ["#ffe3d6", "#f0a38c", "#c46d5a"], gem: "#ffd1e6", tone: "#f0a38c", price: 850, blurb: "Warm rose gold with blush-pink gems." },
  { id: "witch-hat", name: "Witch Hat", kind: "static", family: "wear", piece: "witch", tone: "#8a5bd6", price: 900, blurb: "A wide-brimmed purple hat with a gold buckle." },
  { id: "gold-bezel", name: "Gold Bezel", kind: "static", family: "bezel", colors: ["#fff1b8", "#f5c231", "#b9770e"], gem: "#ff6a6a", tone: "#f5c231", price: 900, blurb: "A heavy gold ring set with four rubies." },
  { id: "flower-crown", name: "Flower Crown", kind: "static", family: "wear", piece: "flowers", tone: "#ff9ac8", price: 1000, blurb: "Seven blossoms woven along the top." },
  { id: "obsidian-bezel", name: "Obsidian Bezel", kind: "static", family: "bezel", colors: ["#5b5f78", "#2a2d40", "#12131f"], gem: "#b08cff", tone: "#8a7bd8", price: 1000, blurb: "Dark volcanic glass with violet gems." },
  { id: "emerald-bezel", name: "Emerald Bezel", kind: "static", family: "bezel", colors: ["#c8ffe4", "#3ddc97", "#0f8f5f"], gem: "#ffffff", tone: "#3ddc97", price: 1200, blurb: "Deep green enamel with bright white stones." },
  { id: "sapphire-bezel", name: "Sapphire Bezel", kind: "static", family: "bezel", colors: ["#cfe0ff", "#5a8cff", "#2a4fc0"], gem: "#ffd23f", tone: "#5a8cff", price: 1200, blurb: "Royal blue enamel with four golden gems." },

  // ---- Moving ----
  { id: "leaf-spiral", name: "Leaf Spiral", kind: "animated", family: "orbit", shape: "leaf", colors: ["#58d68d", "#9be87a"], count: 6, seconds: 14, tone: "#58d68d", price: 1000, blurb: "Leaves circle slowly, tumbling as they go." },
  { id: "heart-orbit", name: "Heart Orbit", kind: "animated", family: "orbit", shape: "heart", colors: ["#ff6b9a", "#ff9ec0"], count: 5, seconds: 12, tone: "#ff6b9a", price: 1100, blurb: "Five hearts circle around you." },
  { id: "note-rise", name: "Song Rise", kind: "animated", family: "rise", shape: "note", colors: ["#ff9ad1", "#8fd9ff"], count: 6, seconds: 5, tone: "#ff9ad1", price: 1150, blurb: "Notes float up and fade, like a tune." },
  { id: "note-orbit", name: "Sound Orbit", kind: "animated", family: "orbit", shape: "note", colors: ["#ff9ad1", "#c9a2ff"], count: 4, seconds: 9, scale: 1.15, tone: "#ff9ad1", price: 1200, blurb: "A few notes loop around your photo." },
  { id: "snow-orbit", name: "Snow Globe", kind: "animated", family: "orbit", shape: "snow", colors: ["#bfe9ff", "#ffffff"], count: 7, seconds: 16, tone: "#bfe9ff", price: 1250, blurb: "Snowflakes drift in a slow circle." },
  { id: "ghost-orbit", name: "Friendly Ghosts", kind: "animated", family: "orbit", shape: "ghost", colors: ["#e6ecff", "#c4cff5"], count: 3, seconds: 11, scale: 1.2, tone: "#d9e4ff", price: 1300, blurb: "Three small ghosts float around." },
  { id: "heart-rise", name: "Love Float", kind: "animated", family: "rise", shape: "heart", colors: ["#ff6b9a", "#ffb0cc"], count: 7, seconds: 5.5, tone: "#ff6b9a", price: 1300, blurb: "Hearts drift upward and disappear." },
  { id: "candy-loop", name: "Candy Loop", kind: "animated", family: "loop", colors: ["#ff8fba", "#8fd9ff", "#fff08f"], seconds: 7, tone: "#ff8fba", price: 1300, blurb: "A pastel ring that never stops turning." },
  { id: "sunset-loop", name: "Sunset Loop", kind: "animated", family: "loop", colors: ["#ff7a59", "#ffcf5a", "#ff4fa8"], seconds: 8, tone: "#ff7a59", price: 1400, blurb: "Orange, gold and pink, rolling around." },
  { id: "ocean-loop", name: "Deep Ocean", kind: "animated", family: "loop", colors: ["#2a7fff", "#37e0d0", "#8fe9ff"], seconds: 9, tone: "#2a7fff", price: 1400, blurb: "Blue and teal currents circling you." },
  { id: "sonar-pulse", name: "Sonar", kind: "animated", family: "pulse", color: "#3ef0b0", seconds: 3, tone: "#3ef0b0", price: 1400, blurb: "Green rings ping outward." },
  { id: "bat-swarm", name: "Bat Swarm", kind: "animated", family: "orbit", shape: "bat", colors: ["#8a5bd6", "#5a3aa0"], count: 4, seconds: 10, scale: 1.2, tone: "#8a5bd6", price: 1400, blurb: "Bats circle in the dark." },
  { id: "toxic-loop", name: "Toxic Loop", kind: "animated", family: "loop", colors: ["#9dff3a", "#1fd14f", "#e9ff7a"], seconds: 6, tone: "#9dff3a", price: 1500, blurb: "A radioactive green ring." },
  { id: "heartbeat-pulse", name: "Heartbeat", kind: "animated", family: "pulse", color: "#ff4d6d", seconds: 1.6, heart: true, tone: "#ff4d6d", price: 1500, blurb: "A heart that beats, with ripples." },
  { id: "star-orbit", name: "Starlight Orbit", kind: "animated", family: "orbit", shape: "star", colors: ["#ffd23f", "#fff2a0"], count: 6, seconds: 13, tone: "#ffd23f", price: 1500, blurb: "Gold stars circle and twinkle." },
  { id: "firefly-jar", name: "Firefly Jar", kind: "animated", family: "rise", shape: "spark", colors: ["#e8ff7a", "#9dff3a"], count: 9, seconds: 4.5, tone: "#e8ff7a", price: 1600, blurb: "Fireflies glow and drift up." },
  { id: "planet-parade", name: "Planet Parade", kind: "animated", family: "orbit", shape: "planet", colors: ["#ffb26b", "#8fb2ff"], count: 3, seconds: 18, scale: 1.3, tone: "#ffb26b", price: 1700, blurb: "Ringed planets in a slow parade." },
  { id: "wish-stars", name: "Wish Stars", kind: "animated", family: "rise", shape: "star", colors: ["#ffd23f", "#fff6c2"], count: 7, seconds: 5, scale: 1.1, tone: "#ffd23f", price: 1700, blurb: "Stars rise and fade, one wish each." },
  { id: "coin-fountain", name: "Coin Fountain", kind: "animated", family: "rise", shape: "coin", colors: ["#f6bb30", "#ffd96a"], count: 7, seconds: 4.2, scale: 1.1, tone: "#f6bb30", price: 1800, blurb: "Rozaki coins pop up and vanish." },
  { id: "equalizer", name: "Equalizer", kind: "animated", family: "equalizer", colors: ["#4dd2ff", "#8a7bff"], bars: 28, seconds: 1.1, tone: "#4dd2ff", price: 1800, blurb: "Sound bars dance around your photo." },
  { id: "galaxy-loop", name: "Galaxy Loop", kind: "animated", family: "loop", colors: ["#7a5cff", "#ff5ce1", "#4fe2ff"], seconds: 10, tone: "#7a5cff", price: 1900, blurb: "Purple, pink and cyan, like a nebula." },
  { id: "shockwave", name: "Shockwave", kind: "animated", family: "pulse", color: "#ff8a3d", seconds: 2.2, tone: "#ff8a3d", price: 2000, blurb: "Orange rings burst outward." },
  { id: "bass-drop", name: "Bass Drop", kind: "animated", family: "equalizer", colors: ["#ff4fd8", "#ffd23f"], bars: 20, seconds: 0.7, tone: "#ff4fd8", price: 2300, blurb: "Big pink bars, fast and heavy." },
  { id: "storm-cloud", name: "Storm Cloud", kind: "animated", family: "storm", tone: "#8aa0ff", price: 2400, blurb: "A dark cloud rains over you and flashes." },
];
