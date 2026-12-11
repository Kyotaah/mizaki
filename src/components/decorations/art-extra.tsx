import type { CSSProperties, ReactNode } from "react";
import { anim, n2, polar, range, star4, type Art } from "./geometry";
import { Glint, GlowFilter } from "./parts";
import { EXTRA_SPECS, type ExtraSpec, type ShapeId, type WearPiece } from "./catalog-extra";

/**
 * Artwork for the second collection (see catalog-extra.ts).
 *
 * Every decoration is a small recipe: a family (rings of shapes, metal bezels,
 * headwear, orbiting shapes, rising shapes, spinning loops, pulses, equalizer
 * bars, a storm) plus a few colours. Same finish as the first collection: a
 * dark outline, flat colour, one highlight and a Mizaki glint.
 */

const INK = "#2a2440";
const OUTLINE = { stroke: INK, strokeOpacity: 0.62, strokeWidth: 0.7, strokeLinejoin: "round" as const };

/* ---------- Shapes, drawn about the origin and roughly 12 units tall ---------- */

type Paint = { fill: string; alt: string };

const SHAPES: Record<ShapeId, (p: Paint) => ReactNode> = {
  heart: ({ fill }) => (
    <g>
      <path d="M0 5.4C-8.2-0.8-5.2-6.6 0-3.2C5.2-6.6 8.2-0.8 0 5.4Z" fill={fill} {...OUTLINE} />
      <path d="M-4.6-2.6C-3.6-4.4-1.8-4.4-1-3.4" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" opacity="0.85" />
    </g>
  ),
  leaf: ({ fill, alt }) => (
    <g>
      <path d="M0-6C5.4-2.8 5.4 3.2 0 6C-5.4 3.2-5.4-2.8 0-6Z" fill={fill} {...OUTLINE} />
      <path d="M0-4.6V4.6M0-1.2L2.4-3M0 1.6L-2.4-0.2" fill="none" stroke={alt} strokeWidth="0.7" strokeLinecap="round" opacity="0.9" />
    </g>
  ),
  drop: ({ fill }) => (
    <g>
      <path d="M0-6C3.4-1.4 5.2 1.2 5.2 2.8A5.2 5.2 0 0 1-5.2 2.8C-5.2 1.2-3.4-1.4 0-6Z" fill={fill} {...OUTLINE} />
      <path d="M-2.6 2.2C-2.8 3.6-1.8 4.6-0.6 4.8" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" opacity="0.9" />
    </g>
  ),
  diamond: ({ fill, alt }) => (
    <g>
      <path d="M0-6L5 0L0 6L-5 0Z" fill={fill} {...OUTLINE} />
      <path d="M-5 0H5M0-6L-2.2 0L0 6L2.2 0Z" fill="none" stroke={alt} strokeWidth="0.6" opacity="0.9" />
    </g>
  ),
  clover: ({ fill, alt }) => (
    <g>
      {[[0, -2.8], [2.8, 0], [0, 2.8], [-2.8, 0]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.9" fill={i % 2 ? alt : fill} {...OUTLINE} />)}
      <circle r="1.4" fill={fill} />
      <path d="M0 3.4Q1 6 3 7" fill="none" stroke={INK} strokeOpacity="0.6" strokeWidth="0.8" strokeLinecap="round" />
    </g>
  ),
  moon: ({ fill }) => (
    <g>
      <path d="M2.6-5.8A6 6 0 1 0 2.6 5.8A4.7 4.7 0 1 1 2.6-5.8Z" fill={fill} {...OUTLINE} />
      <path d="M-3-3.4C-3.6-1.6-3.6 0.6-3 2.4" fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
    </g>
  ),
  note: ({ fill, alt }) => (
    <g>
      <path d="M1.2 3.6V-5.6Q5.4-5 5-1.2" fill="none" stroke={INK} strokeOpacity="0.62" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M1.2 3.6V-5.6Q5.4-5 5-1.2" fill="none" stroke={alt} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="-1.4" cy="3.8" rx="3" ry="2.3" transform="rotate(-18 -1.4 3.8)" fill={fill} {...OUTLINE} />
    </g>
  ),
  paw: ({ fill, alt }) => (
    <g>
      <ellipse cx="0" cy="2.6" rx="3.8" ry="3.1" fill={fill} {...OUTLINE} />
      {[[-4.2, -1.2], [-1.5, -4.2], [1.5, -4.2], [4.2, -1.2]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="1.6" ry="2" fill={alt} {...OUTLINE} />)}
    </g>
  ),
  snow: ({ fill, alt }) => (
    <g>
      <path d="M0-6V6M-5.2-3L5.2 3M-5.2 3L5.2-3" fill="none" stroke={INK} strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M0-6V6M-5.2-3L5.2 3M-5.2 3L5.2-3" fill="none" stroke={fill} strokeWidth="1.1" strokeLinecap="round" />
      <path d="M-1.6-4.4L0-3L1.6-4.4M-1.6 4.4L0 3L1.6 4.4" fill="none" stroke={alt} strokeWidth="0.8" strokeLinecap="round" />
      <circle r="1.3" fill="#fff" />
    </g>
  ),
  flower: ({ fill, alt }) => (
    <g>
      {range(5).map((i) => { const [x, y] = polar(3.1, i * 72); return <circle key={i} cx={x - 50} cy={y - 50} r="2.6" fill={fill} {...OUTLINE} />; })}
      <circle r="2" fill="#ffd23f" stroke={INK} strokeOpacity="0.5" strokeWidth="0.6" />
      <circle r="0.7" cx="-0.5" cy="-0.6" fill={alt} />
    </g>
  ),
  star: ({ fill }) => (
    <g>
      <path d={`M${range(10).map((i) => polar(i % 2 ? 2.6 : 6, i * 36).map((v) => n2(v - 50)).join(" ")).join("L")}Z`} fill={fill} {...OUTLINE} />
      <path d="M-1.6-1.2L0-4L1-1.8" fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
    </g>
  ),
  bolt: ({ fill }) => (
    <g>
      <path d="M1.6-6.4L-4 1H-0.4L-1.8 6.4L4.2-1.4H0.6Z" fill={fill} {...OUTLINE} />
    </g>
  ),
  bat: ({ fill, alt }) => (
    <g>
      <path d="M0-2.4L1.2-3.6L2.4-2.4C4-4.6 6.4-4.2 8-2.6C7-1.2 7 0.6 5.8 2C4.8 1 3.8 1 2.8 2.2C2 1 1 1 0 3.2C-1 1-2 1-2.8 2.2C-3.8 1-4.8 1-5.8 2C-7 0.6-7-1.2-8-2.6C-6.4-4.2-4-4.6-2.4-2.4L-1.2-3.6Z" fill={fill} {...OUTLINE} />
      <circle cx="-0.9" cy="-0.6" r="0.55" fill={alt} />
      <circle cx="0.9" cy="-0.6" r="0.55" fill={alt} />
    </g>
  ),
  ghost: ({ fill }) => (
    <g>
      <path d="M-4.6 5.6V-0.6A4.6 4.6 0 0 1 4.6-0.6V5.6L3 4.2L1.5 5.6L0 4.2L-1.5 5.6L-3 4.2Z" fill={fill} {...OUTLINE} />
      <circle cx="-1.7" cy="-0.8" r="0.9" fill={INK} />
      <circle cx="1.7" cy="-0.8" r="0.9" fill={INK} />
      <path d="M-0.8 1.6Q0 2.4 0.8 1.6" fill="none" stroke={INK} strokeWidth="0.6" strokeLinecap="round" />
    </g>
  ),
  planet: ({ fill, alt }) => (
    <g>
      <circle r="4" fill={fill} {...OUTLINE} />
      <path d="M-2.6-1.6C-1.2-2.6 1.2-2.6 2.6-1.6" fill="none" stroke="#fff" strokeWidth="0.7" strokeLinecap="round" opacity="0.5" />
      <ellipse rx="7" ry="1.9" transform="rotate(-20)" fill="none" stroke={INK} strokeOpacity="0.55" strokeWidth="2" />
      <ellipse rx="7" ry="1.9" transform="rotate(-20)" fill="none" stroke={alt} strokeWidth="1" />
    </g>
  ),
  coin: ({ fill, alt }) => (
    <g>
      <circle r="5" fill={fill} stroke="#b9770e" strokeWidth="0.8" />
      <circle r="3.6" fill="none" stroke={alt} strokeWidth="0.6" opacity="0.9" />
      <path d={star4(2.8)} fill="#a8660a" />
      <path d="M-3.2-2.4A4.2 4.2 0 0 1-0.4-4.4" fill="none" stroke="#fff" strokeWidth="0.7" strokeLinecap="round" opacity="0.9" />
    </g>
  ),
  spark: ({ fill }) => (
    <g>
      <circle r="3.4" fill={fill} opacity="0.28" />
      <circle r="1.7" fill={fill} />
      <circle r="0.7" cx="-0.4" cy="-0.4" fill="#fff" />
    </g>
  ),
};

/** Shapes that point away from the centre when placed on a ring. */
const OUTWARD = new Set<ShapeId>(["leaf", "drop", "moon", "bat"]);
/** Shapes that stay upright while the ring they ride on turns. */
const UPRIGHT = new Set<ShapeId>(["heart", "note", "ghost", "star", "snow", "planet", "coin", "flower", "clover", "paw", "diamond", "bolt", "spark"]);

/* ---------- Family: a ring of little shapes (still) ---------- */

function motif(spec: Extract<ExtraSpec, { family: "motif" }>): Art {
  const { shape, colors, count, scale = 1 } = spec;
  const Shape = SHAPES[shape];
  return {
    Front: () => (
      <g>
        <circle cx="50" cy="50" r="42" fill="none" stroke={INK} strokeOpacity="0.55" strokeWidth="2.6" />
        <circle cx="50" cy="50" r="42" fill="none" stroke={colors[0]} strokeWidth="1.2" opacity="0.7" />
        {range(count).map((i) => {
          const angle = (i * 360) / count;
          const [x, y] = polar(42, angle);
          const turn = OUTWARD.has(shape) ? angle : 0;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${turn}) scale(${n2(0.92 * scale)})`}>
              <Shape fill={i % 2 ? colors[1] : colors[0]} alt={i % 2 ? colors[0] : colors[1]} />
            </g>
          );
        })}
        <Glint x={polar(46, 135)[0]} y={polar(46, 135)[1]} s={3.4} />
      </g>
    ),
  };
}

/* ---------- Family: a metal bezel with four gems (still) ---------- */

function bezel(spec: Extract<ExtraSpec, { family: "bezel" }>): Art {
  const [c1, c2, c3] = spec.colors;
  return {
    Front: ({ u }) => (
      <g>
        <defs>
          <linearGradient id={`${u}m`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={c1} />
            <stop offset="0.5" stopColor={c2} />
            <stop offset="1" stopColor={c3} />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="42.4" fill="none" stroke={INK} strokeOpacity="0.8" strokeWidth="9" />
        <circle cx="50" cy="50" r="42.4" fill="none" stroke={`url(#${u}m)`} strokeWidth="7.4" />
        <circle cx="50" cy="50" r="45.4" fill="none" stroke="#fff" strokeWidth="0.7" opacity="0.4" />
        <circle cx="50" cy="50" r="39.6" fill="none" stroke="#000" strokeWidth="0.8" opacity="0.28" />
        {range(24).filter((i) => i % 6 !== 0).map((i) => { const [x, y] = polar(42.4, i * 15); return <circle key={i} cx={x} cy={y} r="0.9" fill="#fff" opacity="0.6" />; })}
        {range(4).map((i) => {
          const [x, y] = polar(42.4, i * 90);
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${i * 90}) scale(0.9)`}>
              <path d="M0-5.2L4.2 0L0 5.2L-4.2 0Z" fill={spec.gem} stroke={INK} strokeOpacity="0.7" strokeWidth="0.8" strokeLinejoin="round" />
              <path d="M-2.6-0.4L0-3.2L1.2-1.4" fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.9" />
            </g>
          );
        })}
        <Glint x={polar(48, 45)[0]} y={polar(48, 45)[1]} s={3.4} />
      </g>
    ),
  };
}

/* ---------- Family: headwear (still) ---------- */

const Mirrored = ({ children }: { children: ReactNode }) => (
  <>
    <g>{children}</g>
    <g transform="translate(100 0) scale(-1 1)">{children}</g>
  </>
);

const edge = (extra: CSSProperties = {}): CSSProperties => ({ stroke: INK, strokeOpacity: 0.65, strokeWidth: 0.9, strokeLinejoin: "round", ...extra });

const WEAR: Record<WearPiece, (u: string) => Art> = {
  bunny: () => ({
    Back: () => (
      <Mirrored>
        <path d="M31 22C25 11 26 1.4 32 1.4C38 1.4 41 11 42 22Z" fill="#fff4f8" style={edge()} />
        <path d="M32.4 19C29.6 11 30 4.6 32.2 4.6C34.6 4.6 36.4 11 37 19Z" fill="#ffb6d1" />
      </Mirrored>
    ),
    Front: () => <Glint x={64} y={11} s={3.4} />,
  }),
  fox: () => ({
    Back: () => (
      <Mirrored>
        <path d="M28 24L31 2L47 17Z" fill="#ff8f3d" style={edge()} />
        <path d="M32 19L33.4 8L41.6 15.6Z" fill="#fff1de" />
        <path d="M31 2L33.6 9L29.4 6.6Z" fill="#3a2a2a" opacity="0.85" />
      </Mirrored>
    ),
  }),
  wolf: () => ({
    Back: () => (
      <Mirrored>
        <path d="M27 25L30.4 0.6L48 17Z" fill="#9aa6c0" style={edge()} />
        <path d="M31.4 20L32.8 7L42 15.6Z" fill="#5d6785" />
        <path d="M30.4 0.6L33.6 8.4L28.8 5.6Z" fill="#2b3148" />
      </Mirrored>
    ),
  }),
  bear: () => ({
    Back: () => (
      <Mirrored>
        <circle cx="29" cy="20" r="9.6" fill="#c98f5a" style={edge()} />
        <circle cx="29.6" cy="20.4" r="5" fill="#f1cfa4" />
      </Mirrored>
    ),
  }),
  antlers: () => ({
    Front: () => (
      <Mirrored>
        {[INK, "#b88a5a"].map((color, k) => (
          <path key={k} d="M41 17C39 11 37.4 7 35 2.6M38.2 10.6C34.6 9.6 31.6 8.6 28.6 4.4M36.4 6.6C34.6 4.6 33 4 31.4 1.8" fill="none" stroke={color} strokeOpacity={k ? 1 : 0.65} strokeWidth={k ? 2 : 3.4} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </Mirrored>
    ),
  }),
  witch: () => ({
    Front: ({ u }) => (
      <g>
        <defs>
          <linearGradient id={`${u}w`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#a67cf0" />
            <stop offset="1" stopColor="#5a3aa0" />
          </linearGradient>
        </defs>
        <path d="M37 15C40 8 44 4 50 -1.5C52 5 56 9 63 15Z" fill={`url(#${u}w)`} style={edge()} />
        <path d="M50 -1.5C54 0 57 2 58.6 5.6" fill="none" stroke="#5a3aa0" strokeWidth="2.2" strokeLinecap="round" />
        <ellipse cx="50" cy="15.6" rx="25" ry="5" fill={`url(#${u}w)`} style={edge()} />
        <path d="M39.6 13.2C46 15.4 54 15.4 60.4 13.2L60 10.8C54 12.8 46 12.8 40 10.8Z" fill="#2a2440" />
        <rect x="46.6" y="10.8" width="6.8" height="4.2" rx="0.8" fill="#ffd23f" style={edge({ strokeWidth: 0.6 })} />
        <rect x="48.4" y="12" width="3.2" height="1.8" rx="0.4" fill="#5a3aa0" />
      </g>
    ),
  }),
  party: () => ({
    Front: ({ u }) => (
      <g transform="rotate(16 50 16)">
        <defs>
          <clipPath id={`${u}c`}><path d="M42 18L50 -2L58 18Z" /></clipPath>
        </defs>
        <path d="M42 18L50 -2L58 18Z" fill="#ff5da8" style={edge()} />
        <g clipPath={`url(#${u}c)`}>
          {[2, 7, 12].map((y) => <path key={y} d={`M38 ${y + 4}L62 ${y - 2}`} stroke="#ffe14d" strokeWidth="2.2" />)}
        </g>
        <circle cx="50" cy="-1" r="3.2" fill="#8fd9ff" style={edge()} />
        <ellipse cx="50" cy="18" rx="8.6" ry="1.8" fill="#ffd23f" style={edge({ strokeWidth: 0.6 })} />
      </g>
    ),
  }),
  santa: () => ({
    Front: () => (
      <g>
        <path d="M30 17C31 7 40 1.6 50 2.4C59 3 64 8 67 15C70 17 72 19 74 24C70 22 66 21.6 63 20L34 18Z" fill="#ff4d4d" style={edge()} />
        <path d="M44 4C48 5 52 5 56 4" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.5" />
        <rect x="27" y="14.6" width="46" height="7" rx="3.5" fill="#fff" style={edge()} />
        <circle cx="74" cy="24" r="4.2" fill="#fff" style={edge()} />
      </g>
    ),
  }),
  headphones: () => ({
    Front: () => (
      <g>
        <path d="M15 52C13 28 30 8 50 8C70 8 87 28 85 52" fill="none" stroke={INK} strokeOpacity="0.7" strokeWidth="6" strokeLinecap="round" />
        <path d="M15 52C13 28 30 8 50 8C70 8 87 28 85 52" fill="none" stroke="#6a7cff" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M24 28C30 18 40 13 50 13" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        {[0, 1].map((side) => (
          <g key={side} transform={side ? "translate(100 0) scale(-1 1)" : undefined}>
            <rect x="9" y="42" width="11" height="22" rx="5" fill="#2a2d52" style={edge()} />
            <rect x="11.6" y="45.6" width="5.6" height="14.8" rx="2.8" fill="#6a7cff" />
            <path d="M12.6 49V54" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
          </g>
        ))}
      </g>
    ),
  }),
  flowers: () => ({
    Front: () => {
      const Flower = SHAPES.flower;
      const tones = ["#ff9ac8", "#ffffff", "#ffb26b", "#c9a2ff"];
      return (
        <g>
          <path d={`M${polar(38.6, -62).join(" ")}A38.6 38.6 0 0 1 ${polar(38.6, 62).join(" ")}`} fill="none" stroke="#2f9e5f" strokeWidth="2" strokeLinecap="round" />
          {range(7).map((i) => {
            const angle = -60 + i * 20;
            const [x, y] = polar(38.6, angle);
            return (
              <g key={i} transform={`translate(${x} ${y}) rotate(${angle}) scale(1.05)`}>
                {i % 2 === 1 && <path d="M-3 4.4C-6 3-7 0.4-6.6-2C-3.6-1.6-2 1-3 4.4Z" fill="#58d68d" style={edge({ strokeWidth: 0.5 })} />}
                <Flower fill={tones[i % tones.length]} alt="#ffe9a0" />
              </g>
            );
          })}
        </g>
      );
    },
  }),
  sprout: () => ({
    Front: () => (
      <g>
        <path d="M50 17C50 12 50 9 50 6.6" fill="none" stroke={INK} strokeOpacity="0.6" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M50 17C50 12 50 9 50 6.6" fill="none" stroke="#58d68d" strokeWidth="1.4" strokeLinecap="round" />
        <Mirrored>
          <path d="M49.4 8.4C43.6 9 39 5.6 38 0.6C44.4 0.4 49 3 49.4 8.4Z" fill="#6fe39a" style={edge()} />
          <path d="M48.4 7C45.4 5.4 42.6 3.6 40.2 2" fill="none" stroke="#2f9e5f" strokeWidth="0.7" strokeLinecap="round" />
        </Mirrored>
      </g>
    ),
  }),
};

function wear(spec: Extract<ExtraSpec, { family: "wear" }>): Art {
  const make = WEAR[spec.piece]("");
  return {
    Back: make.Back,
    Front: (props) => (
      <>
        {WEAR[spec.piece](props.u).Front?.(props)}
        <Glint x={polar(47, 52)[0]} y={polar(47, 52)[1]} s={3} />
      </>
    ),
  };
}

/* ---------- Family: shapes orbiting (moving) ---------- */

function orbit(spec: Extract<ExtraSpec, { family: "orbit" }>): Art {
  const { shape, colors, count, seconds, radius = 43, scale = 1, reverse = false } = spec;
  const Shape = SHAPES[shape];
  const upright = UPRIGHT.has(shape);
  return {
    Front: () => (
      <g className={`d-spin ${reverse ? "d-rev" : ""}`} style={anim(seconds)}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke={colors[0]} strokeWidth="0.7" strokeDasharray="1 4" opacity="0.55" />
        {range(count).map((i) => {
          const angle = (i * 360) / count;
          const [x, y] = polar(radius, angle);
          const turn = OUTWARD.has(shape) ? angle + 90 : 0;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${turn}) scale(${n2(0.9 * scale)})`}>
              <g className={upright ? "d-unspin" : undefined} style={upright ? anim(seconds) : undefined}>
                <Shape fill={i % 2 ? colors[1] : colors[0]} alt={i % 2 ? colors[0] : colors[1]} />
              </g>
            </g>
          );
        })}
      </g>
    ),
  };
}

/* ---------- Family: shapes rising and fading (moving) ---------- */

function rise(spec: Extract<ExtraSpec, { family: "rise" }>): Art {
  const { shape, colors, count, seconds, scale = 1 } = spec;
  const Shape = SHAPES[shape];
  return {
    Front: () => (
      <g>
        {range(count).map((i) => {
          const angle = 62 + (i * 236) / Math.max(1, count - 1);
          const [x, y] = polar(40 + (i % 3) * 2.4, angle);
          return (
            <g key={i} transform={`translate(${x} ${y}) scale(${n2(0.8 * scale)})`}>
              <g className="d-rise" style={anim(seconds, -(i * seconds) / count)}>
                <Shape fill={i % 2 ? colors[1] : colors[0]} alt={i % 2 ? colors[0] : colors[1]} />
              </g>
            </g>
          );
        })}
      </g>
    ),
  };
}

/* ---------- Family: a spinning gradient loop (moving) ---------- */

function loop(spec: Extract<ExtraSpec, { family: "loop" }>): Art {
  const { colors, seconds } = spec;
  return {
    Front: ({ u }) => (
      <g>
        <defs>
          <linearGradient id={`${u}l`} x1="0" y1="0" x2="1" y2="1">
            {colors.map((c, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={c} />)}
          </linearGradient>
        </defs>
        <g className="d-spin" style={anim(seconds)}>
          <circle cx="50" cy="50" r="41.6" fill="none" stroke={INK} strokeOpacity="0.6" strokeWidth="5" />
          <circle cx="50" cy="50" r="41.6" fill="none" stroke={`url(#${u}l)`} strokeWidth="3.4" strokeDasharray="32 7" strokeLinecap="round" />
        </g>
        <g className="d-spin d-rev" style={anim(seconds * 1.6)}>
          <circle cx="50" cy="50" r="46.4" fill="none" stroke={`url(#${u}l)`} strokeWidth="0.9" strokeDasharray="2 7" strokeLinecap="round" opacity="0.75" />
        </g>
      </g>
    ),
  };
}

/* ---------- Family: rings that ping outwards (moving) ---------- */

function pulse(spec: Extract<ExtraSpec, { family: "pulse" }>): Art {
  const { color, seconds, heart } = spec;
  const Heart = SHAPES.heart;
  return {
    Back: () => (
      <g>
        {range(3).map((i) => (
          <circle key={i} className="d-expand" style={anim(seconds, -(i * seconds) / 3)} cx="50" cy="50" r="38" fill="none" stroke={color} strokeWidth="1.8" />
        ))}
      </g>
    ),
    Front: () => (
      <g>
        <circle cx="50" cy="50" r="40.6" fill="none" stroke={color} strokeWidth="0.9" opacity="0.7" />
        {heart && (
          <g transform="translate(50 7.6) scale(1.5)">
            <g className="d-beat" style={anim(seconds)}>
              <Heart fill={color} alt="#fff" />
            </g>
          </g>
        )}
      </g>
    ),
  };
}

/* ---------- Family: equalizer bars (moving) ---------- */

function equalizer(spec: Extract<ExtraSpec, { family: "equalizer" }>): Art {
  const { colors, bars, seconds } = spec;
  return {
    Front: () => (
      <g>
        <circle cx="50" cy="50" r="38.6" fill="none" stroke={INK} strokeOpacity="0.5" strokeWidth="1.4" />
        {range(bars).map((i) => {
          const angle = (i * 360) / bars;
          const height = 5 + ((i * 7) % 5) * 1.5;
          return (
            <g key={i} transform={`translate(50 50) rotate(${n2(angle)})`}>
              <rect className="d-eq" style={anim(seconds, -((i * 0.37) % 1) * seconds)} x="-1.1" y={-39 - height} width="2.2" height={height} rx="1.1" fill={i % 2 ? colors[1] : colors[0]} />
            </g>
          );
        })}
      </g>
    ),
  };
}

/* ---------- Family: a storm cloud (moving) ---------- */

function storm(): Art {
  return {
    Front: ({ u }) => (
      <g>
        <defs>
          <linearGradient id={`${u}s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8f9bc4" />
            <stop offset="1" stopColor="#4a5280" />
          </linearGradient>
          <GlowFilter id={`${u}g`} blur={1.4} />
        </defs>
        {[22, 30, 70, 78].map((x, i) => (
          <path key={x} className="d-fall" style={anim(1.1 + (i % 2) * 0.3, -i * 0.3)} d={`M${x} 22L${x - 1.2} 27`} stroke="#9fd0ff" strokeWidth="1.2" strokeLinecap="round" />
        ))}
        <path className="d-flash" style={anim(4.6)} d="M54 14L49 23H53L50.6 31L58 20H54Z" fill="#ffe14d" filter={`url(#${u}g)`} />
        <path d="M24 16C24 11 28.6 8.4 33 9.6C34.4 4.6 41 2.4 46 4.6C50 2 57 3 59 8C64 6.4 70 8.8 70 14C74 14.4 76 17 76 20C76 24 72 25 70 25H28C23 25 21 20 24 16Z" fill={`url(#${u}s)`} stroke={INK} strokeOpacity="0.65" strokeWidth="0.9" strokeLinejoin="round" />
        <path d="M30 12C33 9.6 38 9 41 10" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.55" />
      </g>
    ),
  };
}

/* ---------- Putting it together ---------- */

function build(spec: ExtraSpec): Art {
  switch (spec.family) {
    case "motif": return motif(spec);
    case "bezel": return bezel(spec);
    case "wear": return wear(spec);
    case "orbit": return orbit(spec);
    case "rise": return rise(spec);
    case "loop": return loop(spec);
    case "pulse": return pulse(spec);
    case "equalizer": return equalizer(spec);
    case "storm": return storm();
  }
}

const GLINT_SPOTS: [number, number][] = [polar(48, 45), polar(48, 315), polar(48, 135), polar(48, 225)];

export const EXTRA_ART: Record<string, Art> = Object.fromEntries(
  EXTRA_SPECS.map((spec, index) => {
    const art = build(spec);
    if (spec.kind === "static") return [spec.id, art];
    const [x, y] = GLINT_SPOTS[index % GLINT_SPOTS.length];
    const Front: Art["Front"] = (props) => (
      <>
        {art.Front?.(props)}
        <Glint x={x} y={y} s={3.4} twinkle={3.4} />
      </>
    );
    return [spec.id, { ...art, Front }];
  }),
);
