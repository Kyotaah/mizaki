/**
 * MIZAKI glyphs: a small set of custom icons drawn for achievements.
 *
 * Every glyph sits on a 24 by 24 grid and is built from two layers: a soft
 * filled shape and a round-cornered outline in the same colour. They take
 * their colour from the surrounding text colour, so they follow the theme and
 * the rarity tint without any extra work.
 *
 * Achievements store their icon as `glyph:<name>`, an image URL, or (in older
 * rows) a plain character. Old values still show up as the closest glyph.
 */

type Part = { d: string; fill?: boolean; dot?: boolean };

const ring = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const dot = (cx: number, cy: number, r: number): Part => ({ d: ring(cx, cy, r), dot: true });

export const GLYPHS = {
  trophy: {
    label: "Trophy",
    parts: [
      { d: "M7.5 3.8h9v6.2a4.5 4.5 0 0 1-9 0V3.8z", fill: true },
      { d: "M7.5 5.6H5a.7.7 0 0 0-.7.7c0 2.5 1.5 4.2 3.6 4.7" },
      { d: "M16.5 5.6H19a.7.7 0 0 1 .7.7c0 2.5-1.5 4.2-3.6 4.7" },
      { d: "M12 14.5v3.3" },
      { d: "M8.6 20.4v-1.6c0-.5.4-1 1-1h4.8c.6 0 1 .5 1 1v1.6H8.6z" },
    ],
  },
  star: {
    label: "Star",
    parts: [{ d: "M12 3.4l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.4z", fill: true }],
  },
  target: {
    label: "Target",
    parts: [
      { d: ring(12, 12, 6.6), fill: true },
      { d: ring(12, 12, 3) },
      dot(12, 12, 1),
      { d: "M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3" },
    ],
  },
  shield: {
    label: "Shield",
    parts: [
      { d: "M12 2.9l7.2 2.6v6c0 4.5-2.9 7.9-7.2 9.6-4.3-1.7-7.2-5.1-7.2-9.6v-6L12 2.9z", fill: true },
      { d: "M4.8 10.2h14.4M12 2.9v18.2" },
    ],
  },
  blades: {
    label: "Crossed blades",
    parts: [
      { d: "M5 5l9.6 9.6M11.6 17.4l5.8-5.8M15.6 15.6L19 19" },
      dot(19.8, 19.8, 1.1),
      { d: "M19 5l-9.6 9.6M12.4 17.4L6.6 11.6M8.4 15.6L5 19" },
      dot(4.2, 19.8, 1.1),
    ],
  },
  gem: {
    label: "Gem",
    parts: [
      { d: "M7.2 4h9.6L21 9.2 12 20.4 3 9.2 7.2 4z", fill: true },
      { d: "M3 9.2h18M10 4L8.5 9.2 12 20.4M14 4l1.5 5.2L12 20.4" },
    ],
  },
  flame: {
    label: "Flame",
    parts: [
      {
        d: "M12 3c.6 3.2 5.5 5.8 5.5 10.6A5.5 5.5 0 0 1 12 19.5a5.5 5.5 0 0 1-5.5-5.9c0-2.3 1.2-3.7 2.3-4.8.2 1.4.9 2.3 1.8 2.8C10.1 8.5 10.3 5.7 12 3z",
        fill: true,
      },
      { d: "M12 19.5c-1.6 0-2.8-1.2-2.8-2.8 0-1.6 1.4-2.4 2.8-4 1.4 1.6 2.8 2.4 2.8 4 0 1.6-1.2 2.8-2.8 2.8z" },
    ],
  },
  crown: {
    label: "Crown",
    parts: [
      { d: "M4.2 18.2L3.4 7.8l4.9 4L12 5.2l3.7 6.6 4.9-4-.8 10.4H4.2z", fill: true },
      { d: "M4.6 21h14.8" },
    ],
  },
  rocket: {
    label: "Rocket",
    parts: [
      { d: "M12 2.6c3.3 2.3 5 5.7 5 9.5l-1.6 3.4H8.6L7 12.1c0-3.8 1.7-7.2 5-9.5z", fill: true },
      { d: ring(12, 9.4, 1.8) },
      { d: "M8.6 15.5L5.8 18.4l.5-4.2L7.4 12M15.4 15.5l2.8 2.9-.5-4.2L16.6 12M10.4 18.6L12 21.6l1.6-3" },
    ],
  },
  controller: {
    label: "Controller",
    parts: [
      {
        d: "M7.4 7.2h9.2a4.6 4.6 0 0 1 4.5 3.7l.9 4.6a2.9 2.9 0 0 1-4.9 2.5l-2-1.8H8.9l-2 1.8a2.9 2.9 0 0 1-4.9-2.5l.9-4.6a4.6 4.6 0 0 1 4.5-3.7z",
        fill: true,
      },
      { d: "M8.2 10.2v3.6M6.4 12h3.6" },
      dot(15.4, 11, 0.95),
      dot(17.8, 13, 0.95),
    ],
  },
  spark: {
    label: "Spark",
    parts: [
      { d: "M10.5 3c.7 4 2 5.3 6 6-4 .7-5.3 2-6 6-.7-4-2-5.3-6-6 4-.7 5.3-2 6-6z", fill: true },
      { d: "M18 15.5c.3 1.5.8 2 2.3 2.3-1.5.3-2 .8-2.3 2.3-.3-1.5-.8-2-2.3-2.3 1.5-.3 2-.8 2.3-2.3z" },
    ],
  },
  medal: {
    label: "Medal",
    parts: [
      { d: "M8.6 10L6 3.4h4l2 4 2-4h4L15.4 10" },
      { d: ring(12, 14.6, 5.4), fill: true },
      { d: ring(12, 14.6, 2.4) },
    ],
  },
  bolt: {
    label: "Bolt",
    parts: [{ d: "M13.6 2.6L5.6 13.4h5.5l-1 8 8.3-11.2h-5.6l.8-7.6z", fill: true }],
  },
  heart: {
    label: "Heart",
    parts: [
      { d: "M12 20.4S3.6 15.5 3.6 9.5a4.5 4.5 0 0 1 8.4-2.2 4.5 4.5 0 0 1 8.4 2.2c0 6-8.4 10.9-8.4 10.9z", fill: true },
    ],
  },
  chat: {
    label: "Chat",
    parts: [
      {
        d: "M5.5 4.5h13A2.5 2.5 0 0 1 21 7v7.5a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V17h-1A2.5 2.5 0 0 1 3 14.5V7a2.5 2.5 0 0 1 2.5-2.5z",
        fill: true,
      },
      dot(8, 10.8, 0.9),
      dot(12, 10.8, 0.9),
      dot(16, 10.8, 0.9),
    ],
  },
  link: {
    label: "Link",
    parts: [
      { d: "M10.2 13.8a3.8 3.8 0 0 0 5.4 0l3-3a3.8 3.8 0 0 0-5.4-5.4l-1.2 1.2" },
      { d: "M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1.2-1.2" },
    ],
  },
  compass: {
    label: "Compass",
    parts: [
      { d: ring(12, 12, 9), fill: true },
      { d: "M15.9 8.1l-2.1 5.7-5.7 2.1 2.1-5.7 5.7-2.1z" },
      dot(12, 12, 1),
    ],
  },
  code: {
    label: "Code",
    parts: [{ d: "M8.4 7.4L3.8 12l4.6 4.6M15.6 7.4l4.6 4.6-4.6 4.6M13.6 5.2l-3.2 13.6" }],
  },
  cube: {
    label: "Block",
    parts: [
      { d: "M12 3l8 4.2-8 4.2-8-4.2L12 3z", fill: true },
      { d: "M4 7.2v9.4L12 21v-9.6M20 7.2v9.4L12 21" },
    ],
  },
  flag: {
    label: "Flag",
    parts: [{ d: "M6 4.2h11.6l-2.3 3.9 2.3 3.9H6", fill: true }, { d: "M6 3v18" }],
  },
  moon: {
    label: "Moon",
    parts: [{ d: "M19.6 14.4A8.2 8.2 0 0 1 9.6 4.4a8.2 8.2 0 1 0 10 10z", fill: true }],
  },
  key: {
    label: "Key",
    parts: [{ d: ring(7.8, 12, 4.3), fill: true }, { d: "M12.1 12H21M18.2 12v3M15.4 12v2.2" }],
  },
  clock: {
    label: "Clock",
    parts: [{ d: ring(12, 12, 9), fill: true }, { d: "M12 7v5l3.3 2" }],
  },
  users: {
    label: "People",
    parts: [
      { d: ring(9, 8.4, 3.3), fill: true },
      { d: "M3.2 19.6a5.8 5.8 0 0 1 11.6 0M15.4 5.4a3 3 0 0 1 0 5.6M17.6 14.2a5.4 5.4 0 0 1 3.4 5.4" },
    ],
  },
  badge: {
    label: "Badge",
    parts: [{ d: "M8.8 3h6.4L21 8.8v6.4L15.2 21H8.8L3 15.2V8.8L8.8 3z", fill: true }, { d: "M8.4 12.2l2.5 2.5 4.7-5" }],
  },
} satisfies Record<string, { label: string; parts: Part[] }>;

export type GlyphName = keyof typeof GLYPHS;
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[];

/** Older achievements saved a plain character. These map each one to a glyph (written as escapes on purpose). */
const LEGACY: Record<string, GlyphName> = {
  "\u{1F3C6}": "trophy",
  "\u{2B50}": "star",
  "\u{1F31F}": "star",
  "\u{1F3AF}": "target",
  "\u{1F6E1}": "shield",
  "\u{2694}": "blades",
  "\u{1F48E}": "gem",
  "\u{1F525}": "flame",
  "\u{1F451}": "crown",
  "\u{1F680}": "rocket",
  "\u{1F3AE}": "controller",
  "\u{1F3C5}": "medal",
  "\u{2728}": "spark",
  "\u{26A1}": "bolt",
  "\u{2764}": "heart",
  "\u{1F4AC}": "chat",
  "\u{1F517}": "link",
  "\u{1F9ED}": "compass",
  "\u{1F4BB}": "code",
  "\u{1F9F1}": "cube",
  "\u{1F6A9}": "flag",
  "\u{1F319}": "moon",
  "\u{1F511}": "key",
  "\u{23F0}": "clock",
  "\u{1F465}": "users",
  "\u{2705}": "badge",
};

export const glyphValue = (name: GlyphName) => `glyph:${name}`;
export const DEFAULT_ICON = glyphValue("trophy");

export function isImageUrl(value: string) {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

/** Works out which glyph a stored icon value stands for. */
export function glyphNameFor(value: string | null | undefined): GlyphName {
  const raw = (value ?? "").trim();
  if (raw.startsWith("glyph:")) {
    const name = raw.slice(6) as GlyphName;
    if (name in GLYPHS) return name;
  }
  const plain = raw.replace(/️/g, "");
  return LEGACY[plain] ?? "medal";
}

type GlyphProps = { name: GlyphName; size?: number; className?: string };

export function Glyph({ name, size = 24, className = "" }: GlyphProps) {
  const glyph = GLYPHS[name];
  return (
    <svg
      className={`glyph ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {glyph.parts.map((part: Part, index: number) =>
        part.dot ? (
          <path key={index} className="g-dot" d={part.d} />
        ) : (
          <g key={index}>
            {part.fill && <path className="g-fill" d={part.d} />}
            <path className="g-line" d={part.d} />
          </g>
        ),
      )}
    </svg>
  );
}

type AchievementIconProps = { icon: string | null | undefined; size?: number; className?: string };

/** An uploaded image if the icon is a link, otherwise the matching glyph. */
export function AchievementIcon({ icon, size = 28, className = "" }: AchievementIconProps) {
  const value = icon ?? "";
  if (isImageUrl(value)) return <img className={className} src={value.trim()} alt="" loading="lazy" />;
  return <Glyph name={glyphNameFor(value)} size={size} className={className} />;
}
