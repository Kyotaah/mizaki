import { anim, arc, circlePath, n2, polar, range, sector, star4, taper, type Art, type Pt } from "./geometry";
import { Glint } from "./parts";

/**
 * The twenty animated decorations.
 *
 * Motion is plain CSS (see styles/decorations.css) and only ever moves,
 * rotates, scales or fades, so it stays smooth on phones. Every drawing is
 * also a good-looking still: with "reduce motion" on, the animation classes do
 * nothing and what remains is the resting pose.
 */

/** A fading trail that follows a head travelling clockwise. */
function Tail({ r, from, to, color, w0, w1, steps = 7 }: { r: number; from: number; to: number; color: string; w0: number; w1: number; steps?: number }) {
  const step = (to - from) / steps;
  return (
    <>
      {range(steps).map((i) => {
        const t = (i + 1) / steps;
        return (
          <path
            key={i}
            d={arc(r, from + step * i, from + step * (i + 1) + 0.6)}
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth={n2(w0 + (w1 - w0) * t)}
            opacity={n2(0.08 + 0.9 * t)}
          />
        );
      })}
    </>
  );
}

/* ---------- 1. Moon Orbit ---------- */

const orbitDot: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <radialGradient id={`${u}m`} cx="0.35" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#dfe6f7" />
          <stop offset="1" stopColor="#9fb0d6" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="42" fill="none" stroke="#78b7ff" strokeOpacity="0.5" strokeWidth="1.1" strokeDasharray="1.2 3.2" strokeLinecap="round" />
      <g className="d-spin" style={anim(8)}>
        <Tail r={42} from={-58} to={0} color="#8fc4ff" w0={0.6} w1={3.2} />
        <circle cx="50" cy="8" r="9.4" fill="#8fc4ff" opacity="0.24" />
        <circle cx="50" cy="8" r="5.8" fill={`url(#${u}m)`} stroke="#6f86bd" strokeWidth="1" />
        <circle cx="48.1" cy="6.5" r="1.3" fill="#9aa9cf" opacity="0.75" />
        <circle cx="52.3" cy="9.6" r="1.7" fill="#9aa9cf" opacity="0.65" />
        <circle cx="52.8" cy="5.7" r="0.8" fill="#9aa9cf" opacity="0.75" />
        <g transform="rotate(180 50 50)">
          <circle cx="50" cy="8" r="2.8" fill="#ffd9a0" stroke="#d58a10" strokeWidth="0.9" />
          <circle cx="49.2" cy="7.2" r="0.9" fill="#fff" />
        </g>
      </g>
    </g>
  ),
};

/* ---------- 2. Rune Circle ---------- */

const RUNES = [
  "M0-2.6V2.6M-1.7-0.8L0-2.6L1.7-0.8",
  "M0-2.6L2.4 1.9H-2.4Z",
  "M0-2.8L1.9 0L0 2.8L-1.9 0Z",
  "M-1.9 0a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
  "M-1.9-2.2L1.9 2.2M1.9-2.2L-1.9 2.2",
  "M-1.7-2.4V2.4M1.7-2.4V2.4M-1.7 0H1.7",
];

const dashSpin: Art = {
  Front: () => (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="d-breathe d-soft" style={anim(3.6)}>
        <circle cx="50" cy="50" r="44.4" stroke="#35e0a6" strokeWidth="10" opacity="0.2" />
      </g>
      <g className="d-spin" style={anim(40)}>
        <circle cx="50" cy="50" r="44.4" stroke="#0b3a36" strokeWidth="6.6" />
        <circle cx="50" cy="50" r="47.5" stroke="#5ff0bd" strokeWidth="0.9" />
        <circle cx="50" cy="50" r="41.3" stroke="#5ff0bd" strokeWidth="0.9" />
        {range(12).map((i) => {
          const [x, y] = polar(44.4, i * 30 + 15);
          return (
            <path key={i} d={RUNES[i % RUNES.length]} transform={`translate(${x} ${y}) rotate(${i * 30 + 15})`} stroke="#8ff7d2" strokeWidth="1" />
          );
        })}
        {[0, 90, 180, 270].map((a) => {
          const [x, y] = polar(47.4, a);
          return <path key={a} d={star4(4.4)} transform={`translate(${x} ${y})`} fill="#e4fff5" stroke="#1d8f73" strokeWidth="0.5" />;
        })}
      </g>
      <g className="d-spin d-rev" style={anim(26)}>
        <circle cx="50" cy="50" r="38.8" stroke="#9ff7d8" strokeWidth="1.2" strokeDasharray="1.4 3.6" />
      </g>
    </g>
  ),
};

/* ---------- 3. Soul Aura ---------- */

const pulseAura: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <radialGradient id={`${u}a`} gradientUnits="userSpaceOnUse" cx="50" cy="50" r="50">
          <stop offset="0.58" stopColor="#b8a2ff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#b8a2ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="d-breathe" style={anim(4)} cx="50" cy="50" r="50" fill={`url(#${u}a)`} />
      {[0, -1.07, -2.14].map((d) => (
        <circle key={d} className="d-expand" style={anim(3.2, d)} cx="50" cy="50" r="38" fill="none" stroke="#e1d6ff" strokeWidth="2.4" opacity="0.6" />
      ))}
    </g>
  ),
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e3d9ff" />
          <stop offset="0.5" stopColor="#b8a2ff" />
          <stop offset="1" stopColor="#f19ac7" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="38.2" fill="none" stroke="#4b32a8" strokeWidth="4.6" opacity="0.55" />
      <circle cx="50" cy="50" r="38.2" fill="none" stroke={`url(#${u}r)`} strokeWidth="3.2" />
      <path d={arc(38.2, -60, 40)} fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.85" />
      {range(6).map((i) => {
        const [x, y] = polar(44.4, i * 60 + 30);
        return <path key={i} className="d-twinkle" style={anim(2.4 + (i % 3) * 0.4, -i * 0.5)} d={star4(3)} transform={`translate(${x} ${y})`} fill="#fff" stroke="#8f78e0" strokeWidth="0.4" />;
      })}
    </g>
  ),
};

/* ---------- 4. Neon Breathe: a sign made of four glass tubes ---------- */

const NEON_ARCS: [number, number][] = [
  [10, 80],
  [100, 170],
  [190, 260],
  [280, 350],
];

const neonBreathe: Art = {
  Front: () => (
    <g fill="none" strokeLinecap="round">
      <g className="d-breathe d-soft" style={anim(3.2)}>
        {NEON_ARCS.map(([a, b]) => (
          <path key={`o${a}`} d={arc(41, a, b)} stroke="#ff3fd0" strokeWidth="12" opacity="0.22" />
        ))}
        {NEON_ARCS.map(([a, b]) => (
          <path key={`i${a}`} d={arc(41, a, b)} stroke="#ff3fd0" strokeWidth="7" opacity="0.38" />
        ))}
      </g>
      {NEON_ARCS.map(([a, b]) => (
        <g key={a}>
          <path d={arc(41, a, b)} stroke="#ff4fd8" strokeWidth="3.8" />
          <path d={arc(41, a, b)} stroke="#ffe3f8" strokeWidth="1.5" />
        </g>
      ))}
      {NEON_ARCS.flatMap(([a, b]) => [a - 4.2, b + 4.2]).map((e) => {
        const [x, y] = polar(41, e);
        return <rect key={e} x="-1.7" y="-3.8" width="3.4" height="7.6" rx="1" transform={`translate(${x} ${y}) rotate(${e})`} fill="#2a2438" stroke="#8d80b8" strokeWidth="0.6" />;
      })}
      <g className="d-breathe" style={anim(3.2, -1.6)}>
        <circle cx="50" cy="50" r="46.2" stroke="#46e6ff" strokeWidth="1.7" strokeDasharray="15 4" opacity="0.95" />
        <circle cx="50" cy="50" r="46.2" stroke="#46e6ff" strokeWidth="5" strokeDasharray="15 4" opacity="0.2" />
      </g>
    </g>
  ),
};

/* ---------- 5. Twin Comets ---------- */

const twinComets: Art = {
  Front: () => (
    <g className="d-spin" style={anim(4.6)}>
      {(
        [
          ["#ffd166", "#fff6d6", "#e0a000", 0],
          ["#7fd4ff", "#effaff", "#2a9bd4", 180],
        ] as const
      ).map(([color, core, edge, turn]) => (
        <g key={turn} transform={`rotate(${turn} 50 50)`}>
          <Tail r={43} from={-72} to={0} color={color} w0={0.4} w1={4.6} steps={9} />
          <Tail r={43} from={-32} to={0} color="#fff" w0={0.3} w1={1.8} steps={5} />
          <circle cx="50" cy="7" r="7.4" fill={color} opacity="0.24" />
          <circle cx="50" cy="7" r="3.7" fill={core} stroke={edge} strokeWidth="1.1" />
          <path d={star4(8)} transform="translate(50 7)" fill="#fff" opacity="0.9" />
        </g>
      ))}
    </g>
  ),
};

/* ---------- 6. Sparkle Drift ---------- */

const SPARKS: [number, number, number][] = [
  [8, 41, 4.4],
  [40, 46, 2.8],
  [78, 42, 5],
  [118, 46, 3],
  [152, 41, 4.4],
  [192, 46, 2.8],
  [230, 42, 5],
  [270, 46, 3],
  [306, 41, 4.4],
  [338, 46, 2.6],
];

const sparkleDrift: Art = {
  Front: ({ u }) => (
    <g className="d-spin" style={anim(48)}>
      <defs>
        <linearGradient id={`${u}y`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset="1" stopColor="#ffbe1f" />
        </linearGradient>
        <linearGradient id={`${u}k`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe0f0" />
          <stop offset="1" stopColor="#ff7fb8" />
        </linearGradient>
      </defs>
      {SPARKS.map(([a, r, s], i) => {
        const [x, y] = polar(r, a);
        const pink = i % 3 === 2;
        return (
          <g key={a} transform={`translate(${x} ${y})`}>
            <g className="d-twinkle" style={anim(2.2 + (i % 3) * 0.5, -i * 0.47)}>
              <circle r={n2(s * 1.1)} fill={pink ? "#ff9fcf" : "#ffd23f"} opacity="0.28" />
              <path d={star4(n2(s * 1.75))} fill={`url(#${u}${pink ? "k" : "y"})`} stroke={pink ? "#c93d82" : "#b87d00"} strokeWidth="0.55" strokeLinejoin="round" />
              <path d={star4(n2(s * 0.7))} fill="#fff" opacity="0.9" />
            </g>
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- 7. Petal Drift ---------- */

const SAKURA = "M0-5.2C3.9-5.2 5.6-1.3 3.8 2.6C2.9 4.6 0.8 4.4 0 2.8C-0.8 4.4-2.9 4.6-3.8 2.6C-5.6-1.3-3.9-5.2 0-5.2Z";

const petalDrift: Art = {
  Front: ({ u }) => (
    <g className="d-spin" style={anim(26)}>
      <defs>
        <linearGradient id={`${u}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0f6" />
          <stop offset="0.5" stopColor="#ffc0d8" />
          <stop offset="1" stopColor="#ff7fb0" />
        </linearGradient>
      </defs>
      {range(9).map((i) => {
        const [x, y] = polar(42.4 + (i % 2) * 2.6, i * 40);
        const big = i % 3 === 0 ? 1.55 : 1.25;
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${i * 40 + 20})`}>
            <g className="d-tumble" style={anim(6 + (i % 4) * 1.3, -i * 0.9)}>
              <g transform={`scale(${big})`}>
                <path d={SAKURA} fill={`url(#${u}s)`} stroke="#e0578a" strokeWidth="0.55" strokeLinejoin="round" />
                <path d="M0 2.4V-3.4" stroke="#e0578a" strokeWidth="0.35" opacity="0.6" />
                <path d="M-2.4 -2.8C-1.6 -4 -0.6 -4.4 0.4 -4.4" fill="none" stroke="#fff" strokeWidth="0.55" strokeLinecap="round" opacity="0.9" />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- 8. Cyber Radar: a targeting frame with a sweeping scan ---------- */

const BLIPS: [number, number][] = [
  [40, 43],
  [118, 40.5],
  [200, 45],
  [286, 41.5],
];

const radarSweep: Art = {
  Back: () => (
    <g>
      <g fill="none" stroke="#6dffb0" strokeOpacity="0.4">
        <circle cx="50" cy="50" r="44.6" strokeWidth="1" />
        <circle cx="50" cy="50" r="40.2" strokeWidth="1" />
      </g>
      {range(36).map((i) => {
        const [x0, y0] = polar(44.6, i * 10);
        const [x1, y1] = polar(i % 3 === 0 ? 47.4 : 46, i * 10);
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#6dffb0" strokeOpacity="0.55" strokeWidth="0.8" strokeLinecap="round" />;
      })}
      {[45, 135, 225, 315].map((a) => (
        <g key={a}>
          <path d={arc(48.4, a - 17, a + 17)} fill="none" stroke="#0d4a36" strokeWidth="4.6" strokeLinecap="round" />
          <path d={arc(48.4, a - 17, a + 17)} fill="none" stroke="#6dffb0" strokeWidth="2.6" strokeLinecap="round" />
          <path d={arc(48.4, a - 15, a - 2)} fill="none" stroke="#e6fff2" strokeWidth="0.8" strokeLinecap="round" opacity="0.9" />
        </g>
      ))}
      <g className="d-spin" style={anim(3.6)}>
        {range(8).map((i) => (
          <path key={i} d={sector(37, 45, -52 + i * 6.4, -52 + (i + 1) * 6.4 + 0.4)} fill="#6dffb0" opacity={n2(((i + 1) / 8) * 0.6)} />
        ))}
        <line x1="50" y1="13" x2="50" y2="5" stroke="#d6ffe8" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      {BLIPS.map(([a, r]) => {
        const [x, y] = polar(r, a);
        return <circle key={a} className="d-ping" style={anim(3.6, n2((a / 360) * 3.6 - 3.6))} cx={x} cy={y} r="1.9" fill="#d6ffe8" opacity="0.95" />;
      })}
    </g>
  ),
};

/* ---------- 9. Cogwork ---------- */

function gearPath(teeth: number, outer: number, root: number, inner: number): string {
  const pitch = 360 / teeth;
  const pts: Pt[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = i * pitch;
    pts.push(polar(root, a - pitch * 0.3), polar(outer, a - pitch * 0.17), polar(outer, a + pitch * 0.17), polar(root, a + pitch * 0.3));
  }
  return `M${pts.map((p) => p.join(" ")).join("L")}Z${circlePath(50, 50, inner)}`;
}

const GEAR = gearPath(16, 48.8, 44.4, 36.8);

const cogTurn: Art = {
  Front: ({ u }) => (
    <g className="d-spin" style={anim(30)}>
      <defs>
        <linearGradient id={`${u}g`} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="92" y2="92">
          <stop offset="0" stopColor="#d4dbec" />
          <stop offset="0.5" stopColor="#8a96b2" />
          <stop offset="1" stopColor="#566280" />
        </linearGradient>
      </defs>
      <path d={GEAR} fillRule="evenodd" fill={`url(#${u}g)`} stroke="#3d4660" strokeWidth="0.7" strokeLinejoin="round" />
      {range(8).map((i) => {
        const [x, y] = polar(40.6, i * 45 + 22.5);
        return <circle key={i} cx={x} cy={y} r="1.1" fill="#eef2fb" stroke="#3d4660" strokeWidth="0.35" />;
      })}
    </g>
  ),
};

/* ---------- 10. Prism Spin ---------- */

const prismSpin: Art = {
  Front: () => (
    <g fill="none">
      <g className="d-spin" style={anim(7)}>
        {range(36).map((i) => (
          <path key={`g${i}`} d={arc(42, i * 10, i * 10 + 10.6)} stroke={`hsl(${i * 10} 95% 62%)`} strokeWidth="8.4" opacity="0.16" />
        ))}
        {range(36).map((i) => (
          <path key={i} d={arc(42, i * 10, i * 10 + 10.6)} stroke={`hsl(${i * 10} 92% 60%)`} strokeWidth="4.2" />
        ))}
      </g>
      <circle cx="50" cy="50" r="44.4" stroke="#fff" strokeOpacity="0.6" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="39.6" stroke="#fff" strokeOpacity="0.6" strokeWidth="0.6" />
    </g>
  ),
};

/* ---------- 11. Frost Shards ---------- */

const SHARD = "M50 1.2L53.6 11L50 19.4L46.4 11Z";
const SHARD_SMALL = "M50 4.6L52.3 10.2L50 15.4L47.7 10.2Z";

const frostShards: Art = {
  Back: ({ u }) => (
    <g strokeLinejoin="round">
      <defs>
        <linearGradient id={`${u}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eaf8ff" />
          <stop offset="1" stopColor="#5bb9f0" />
        </linearGradient>
      </defs>
      {range(6).map((i) => (
        <g key={`s${i}`} transform={`rotate(${i * 60 + 30} 50 50)`}>
          <path className="d-shimmer" style={anim(3.4, -i * 0.57 - 0.3)} d={SHARD_SMALL} fill={`url(#${u}f)`} stroke="#4aa6dc" strokeWidth="0.6" />
        </g>
      ))}
      {range(6).map((i) => (
        <g key={`b${i}`} transform={`rotate(${i * 60} 50 50)`}>
          <g className="d-shimmer" style={anim(3.4, -i * 0.57)}>
            <path d={SHARD} fill={`url(#${u}f)`} stroke="#3d9ad6" strokeWidth="0.7" />
            <path d="M50 1.2L46.4 11L50 12.2Z" fill="#fff" opacity="0.75" />
            <path d="M50 11L55.4 7.4M50 11L44.6 7.4" fill="none" stroke="#cdeeff" strokeWidth="0.9" strokeLinecap="round" />
          </g>
        </g>
      ))}
    </g>
  ),
  Front: () => (
    <g>
      <circle cx="50" cy="50" r="37.2" fill="none" stroke="#cdeeff" strokeWidth="1.2" opacity="0.85" />
      {range(6).map((i) => {
        const [x, y] = polar(45.6, i * 60 + 15);
        return <circle key={i} className="d-twinkle" style={anim(2.6, -i * 0.43)} cx={x} cy={y} r="1" fill="#fff" />;
      })}
    </g>
  ),
};

/* ---------- 12. Ember Rise ---------- */

const EMBER_COLORS = ["#ffd24a", "#ff9d2e", "#ff5a1f"];

const emberRise: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <radialGradient id={`${u}m`} gradientUnits="userSpaceOnUse" cx="50" cy="50" r="50">
          <stop offset="0.68" stopColor="#ff8a1f" stopOpacity="0.85" />
          <stop offset="0.82" stopColor="#ff6a1a" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ff5a1f" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="d-breathe d-soft" style={anim(2.6)} cx="50" cy="50" r="50" fill={`url(#${u}m)`} />
    </g>
  ),
  Front: () => (
    <g>
      {range(18).map((i) => {
        const side = i % 2 === 0 ? 62 + ((i * 11) % 78) : 218 + ((i * 13) % 78);
        const [x, y] = polar(39.5 + (i % 3) * 3, side);
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle className="d-rise" style={anim(2.6 + (i % 3) * 0.5, -i * 0.37)} r={n2(1.3 + (i % 4) * 0.45)} fill={EMBER_COLORS[i % 3]} />
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- 13. Bubble Float ---------- */

const BUBBLES: [number, number, number][] = [
  [10, 70, 2.8],
  [90, 64, 2.3],
  [14, 28, 1.8],
  [87, 30, 3],
  [22, 86, 2.1],
  [78, 88, 2.5],
  [6, 48, 1.6],
  [94, 50, 1.7],
];

const bubbleFloat: Art = {
  Front: () => (
    <g>
      {BUBBLES.map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <g className="d-bubble" style={anim(3.8 + (i % 3) * 0.6, -i * 0.55)}>
            <circle r={n2(r * 1.5)} fill="#7fd8ff" fillOpacity="0.22" stroke="#3fb6e8" strokeWidth="1.1" />
            <path d={`M${n2(-r * 0.85)} ${n2(-r * 0.15)}A${n2(r * 0.9)} ${n2(r * 0.9)} 0 0 1 ${n2(-r * 0.08)} ${n2(-r * 0.9)}`} fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.9" />
          </g>
        </g>
      ))}
    </g>
  ),
};

/* ---------- 14. Saturn Ring: the moon passes in front, then behind ---------- */

function SaturnRings() {
  return (
    <>
      <ellipse cx="50" cy="50" rx="48" ry="12.5" fill="none" stroke="#ffd980" strokeWidth="3.2" />
      <ellipse cx="50" cy="50" rx="44.6" ry="10.6" fill="none" stroke="#fff1c2" strokeWidth="0.9" opacity="0.9" />
    </>
  );
}

const saturnRing: Art = {
  Back: () => (
    <g transform="rotate(-20 50 50)">
      <SaturnRings />
      <g transform="translate(50 50)">
        <circle className="d-moon-back" style={anim(9)} r="3.2" fill="#f3e6c4" stroke="#b79552" strokeWidth="0.8" />
      </g>
    </g>
  ),
  Front: () => (
    <g transform="rotate(-20 50 50)">
      <path d="M2 50A48 12.5 0 0 0 98 50" fill="none" stroke="#ffd980" strokeWidth="3.2" />
      <path d="M5.4 50A44.6 10.6 0 0 0 94.6 50" fill="none" stroke="#fff1c2" strokeWidth="0.9" opacity="0.9" />
      <g transform="translate(50 50)">
        <circle className="d-moon-front" style={anim(9)} r="3.2" fill="#f3e6c4" stroke="#b79552" strokeWidth="0.8" />
      </g>
    </g>
  ),
};

/* ---------- 15. Lightning Arc ---------- */

const BOLT = "M50 13L47.4 9.6L51.2 7.4L48.2 4.2L50.8 1";
const BOLT_SMALL = "M50 13L48.2 10.4L51 8.6L49.4 6";

const lightningArc: Art = {
  Front: () => (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="d-breathe" style={anim(1.6)}>
        <circle cx="50" cy="50" r="39" stroke="#5f8dff" strokeWidth="1.2" opacity="0.6" />
      </g>
      {[35, 125, 215, 305].map((a, i) => (
        <g key={a} transform={`rotate(${a} 50 50)`}>
          <g className="d-flash" style={anim(3, -i * 0.75)}>
            <path d={BOLT} stroke="#3d7bff" strokeWidth="5" opacity="0.5" />
            <path d={BOLT} stroke="#fff8c2" strokeWidth="2" />
          </g>
        </g>
      ))}
      {[80, 170, 260, 350].map((a, i) => (
        <g key={a} transform={`rotate(${a} 50 50)`}>
          <g className="d-flash" style={anim(3, -i * 0.75 - 0.4)}>
            <path d={BOLT_SMALL} stroke="#3d7bff" strokeWidth="4" opacity="0.5" />
            <path d={BOLT_SMALL} stroke="#fff8c2" strokeWidth="1.6" />
          </g>
        </g>
      ))}
    </g>
  ),
};

/* ---------- 16. Glitch Frame ---------- */

const GLITCH_BLOCKS: [number, number][] = [
  [20, 41],
  [75, 44],
  [138, 40],
  [201, 44],
  [255, 41],
  [320, 43],
];

const glitchFrame: Art = {
  Front: () => (
    <g fill="none">
      <g className="d-glitch-a" style={anim(2.6)}>
        <circle cx="50" cy="50" r="41" stroke="#00f0ff" strokeWidth="1.8" strokeDasharray="92 7 41 11 63 5 28 10" />
      </g>
      <g className="d-glitch-b" style={anim(2.6)}>
        <circle cx="50" cy="50" r="41" stroke="#ff2bd6" strokeWidth="1.8" strokeDasharray="58 9 80 6 36 12 46 10" />
      </g>
      <circle cx="50" cy="50" r="41" stroke="#fff" strokeWidth="0.8" opacity="0.9" />
      {GLITCH_BLOCKS.map(([a, r], i) => {
        const [x, y] = polar(r + 4, a);
        return (
          <rect
            key={a}
            className="d-blink"
            style={anim(2.6, -i * 0.43)}
            x={n2(x - 1.6)}
            y={n2(y - 0.7)}
            width="3.2"
            height="1.4"
            fill={i % 2 ? "#ff2bd6" : "#00f0ff"}
            transform={`rotate(${a} ${x} ${y})`}
          />
        );
      })}
    </g>
  ),
};

/* ---------- 17. Aurora Veil ---------- */

const AURORA: [number, number, number, boolean][] = [
  [47, 34, 0.45, false],
  [43, 26, 0.5, true],
  [39.2, 20, 0.4, false],
];

const auroraVeil: Art = {
  Back: ({ u }) => (
    <g fill="none" strokeLinecap="round">
      <defs>
        <linearGradient id={`${u}u`} gradientUnits="userSpaceOnUse" x1="4" y1="50" x2="96" y2="50">
          <stop offset="0" stopColor="#5cffb0" />
          <stop offset="0.5" stopColor="#4fd8e8" />
          <stop offset="1" stopColor="#a58bff" />
        </linearGradient>
      </defs>
      {AURORA.map(([r, seconds, share, reverse], i) => {
        const c = 2 * Math.PI * r;
        const dash = `${n2(c * share)} ${n2(c * (1 - share))}`;
        return (
          <g key={r} className={`d-spin ${reverse ? "d-rev" : ""}`} style={anim(seconds, -i * 4)}>
            <g transform="rotate(-90 50 50)">
              <g className="d-breathe" style={anim(5 + i, -i * 1.3)}>
                <circle cx="50" cy="50" r={r} stroke={`url(#${u}u)`} strokeWidth="6.4" strokeDasharray={dash} opacity="0.4" />
              </g>
              <circle cx="50" cy="50" r={r} stroke={`url(#${u}u)`} strokeWidth="2.2" strokeDasharray={dash} />
            </g>
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- 18. Flame Ring ---------- */

const FLAME = "M45.6 14.6C44.2 9 48.6 6.8 50 0.6C51.4 6.8 55.8 9 54.4 14.6Z";
const FLAME_CORE = "M47.7 14.6C47 11 49.2 9.6 50 6C50.8 9.6 53 11 52.3 14.6Z";

const flameRing: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}fl`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd24a" />
          <stop offset="0.55" stopColor="#ff8a1f" />
          <stop offset="1" stopColor="#e8340f" />
        </linearGradient>
      </defs>
      <g className="d-breathe" style={anim(2.2)}>
        <circle cx="50" cy="50" r="39.4" fill="none" stroke="#ff7a1a" strokeWidth="7" opacity="0.5" />
      </g>
      {range(16).map((i) => {
        const big = i % 2 === 0;
        return (
          <g key={i} transform={`rotate(${i * 22.5} 50 50)`}>
            <g transform={big ? undefined : "translate(50 14.6) scale(0.68) translate(-50 -14.6)"}>
              <g className="d-flicker" style={anim(0.9 + (i % 3) * 0.25, -i * 0.31)}>
                <path d={FLAME} fill={`url(#${u}fl)`} />
                <path d={FLAME_CORE} fill="#fff1a8" opacity="0.9" />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- 19. Vortex ---------- */

const VORTEX_ARMS = range(4).map((k) =>
  taper(
    range(26).map((j) => {
      const t = j / 25;
      return polar(36.8 + t * 12, k * 90 + t * 105);
    }),
    4,
    0.3
  )
);

const vortex: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}v`} gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="90" y2="90">
          <stop offset="0" stopColor="#b48cff" />
          <stop offset="1" stopColor="#4fd8ff" />
        </linearGradient>
      </defs>
      <g className="d-breathe" style={anim(3)}>
        <circle cx="50" cy="50" r="37" fill="none" stroke="#b48cff" strokeWidth="1" opacity="0.6" />
      </g>
      <g className="d-spin" style={anim(5.5)}>
        {VORTEX_ARMS.map((d, i) => (
          <path key={i} d={d} fill={`url(#${u}v)`} stroke={`url(#${u}v)`} strokeWidth="0.8" strokeLinejoin="round" />
        ))}
      </g>
      <g className="d-spin d-rev" style={anim(9)}>
        {range(5).map((i) => {
          const [x, y] = polar(46.5, i * 72);
          return <circle key={i} cx={x} cy={y} r="1.1" fill="#d9ccff" opacity="0.9" />;
        })}
      </g>
    </g>
  ),
};

/* ---------- 20. Eclipse ---------- */

const eclipse: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <radialGradient id={`${u}k`} gradientUnits="userSpaceOnUse" cx="50" cy="50" r="50">
          <stop offset="0.7" stopColor="#fff7d6" stopOpacity="0.95" />
          <stop offset="0.77" stopColor="#ffd27a" stopOpacity="0.72" />
          <stop offset="0.88" stopColor="#ff9f43" stopOpacity="0.3" />
          <stop offset="1" stopColor="#ff8a2a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle className="d-breathe d-soft" style={anim(5)} cx="50" cy="50" r="50" fill={`url(#${u}k)`} />
      {range(32).map((i) => {
        const long = i % 2 === 0;
        const [x0, y0] = polar(38.4, i * 11.25);
        const [x1, y1] = polar(long ? 47.4 : 43.4, i * 11.25);
        return (
          <line
            key={i}
            className="d-breathe d-soft"
            style={anim(3.4, long ? 0 : -1.7)}
            x1={x0}
            y1={y0}
            x2={x1}
            y2={y1}
            stroke="#f5b44a"
            strokeWidth={long ? 1.2 : 0.9}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  ),
  Front: () => (
    <g>
      <circle cx="50" cy="50" r="37" fill="none" stroke="#fff4cc" strokeWidth="1.3" />
      <g className="d-spin" style={anim(12)}>
        <circle cx="50" cy="13" r="5.2" fill="#ffd98a" opacity="0.5" />
        <path d={star4(5.4)} transform="translate(50 13)" fill="#fff" />
      </g>
    </g>
  ),
};


/* ---------- Koi Orbit: two original koi glide around a calm ring ---------- */
const koiOrbit: Art = {
  Back: () => (
    <g className="d-spin" style={anim(18)}>
      <circle cx="50" cy="50" r="45" fill="none" stroke="#7ed5e7" strokeWidth="1.4" strokeDasharray="3 5" opacity="0.55" />
      <g transform="translate(50 5)">
        <path d="M-9 0Q-2 -7 7 -2L12 -7L11 0L12 7L7 2Q-2 7 -9 0Z" fill="#ffb06d" stroke="#fff0d9" strokeWidth="0.8" />
        <circle cx="4" cy="-1" r="0.9" fill="#22334d" />
      </g>
      <g transform="rotate(180 50 50) translate(50 5)">
        <path d="M-9 0Q-2 -7 7 -2L12 -7L11 0L12 7L7 2Q-2 7 -9 0Z" fill="#f1f7ff" stroke="#8dc9dc" strokeWidth="0.8" />
        <circle cx="4" cy="-1" r="0.9" fill="#22334d" />
      </g>
    </g>
  ),
};

/* ---------- Blossom Rain: petals drift and turn at different speeds ---------- */
const blossomRain: Art = {
  Front: () => (
    <g>
      {range(12).map((i) => {
        const [x, y] = polar(45 + (i % 2) * 2, i * 30 + 8);
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${i * 29})`}>
            <g className="d-tumble" style={anim(4.5 + (i % 4) * 0.7, -i * 0.41)}>
              <path d="M0 -4C-4 -2 -3 3 0 4C3 3 4 -2 0 -4Z" fill={i % 2 ? "#ffc4df" : "#f28bbd"} stroke="#fff0f7" strokeWidth="0.7" />
              <path d="M0 -2V3" stroke="#fff" strokeOpacity="0.8" strokeWidth="0.5" />
            </g>
          </g>
        );
      })}
    </g>
  ),
};

/* ---------- Holo Shield: a translucent shield with scanning edges ---------- */
const holoShield: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}hs`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5af3ff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#9b79ff" stopOpacity="0.36" />
        </linearGradient>
      </defs>
      <path d="M50 4L88 18V46C88 67 72 86 50 96C28 86 12 67 12 46V18Z" fill={`url(#${u}hs)`} stroke="#7defff" strokeWidth="1.7" />
      <path className="d-glitch-a" style={anim(3.2)} d="M50 10L82 22V46C82 63 69 80 50 89C31 80 18 63 18 46V22Z" fill="none" stroke="#d5fcff" strokeWidth="1" strokeDasharray="5 3" />
    </g>
  ),
  Front: () => (
    <g className="d-breathe" style={anim(3.5)} fill="none" stroke="#9cf6ff" strokeWidth="1.2">
      <path d="M50 26L64 43L50 60L36 43Z" />
      <path d="M50 32V55M39 43H61" />
    </g>
  ),
};

/* ---------- Starforge: orbiting shards and a bright central spark ---------- */
const starforge: Art = {
  Back: () => (
    <g>
      <circle cx="50" cy="50" r="46" fill="none" stroke="#f3bd69" strokeWidth="1.2" strokeDasharray="2 4" />
      <g className="d-spin" style={anim(8)}>
        {range(8).map((i) => {
          const [x, y] = polar(45, i * 45);
          return <path key={i} d="M0 -4L1.5 -1.5L4 0L1.5 1.5L0 4L-1.5 1.5L-4 0L-1.5 -1.5Z" transform={`translate(${x} ${y})`} fill="#ffe4a3" stroke="#d69a4a" strokeWidth="0.7" />;
        })}
      </g>
    </g>
  ),
  Front: () => (
    <g className="d-twinkle" style={anim(2.7)}>
      <path d="M50 2L53 44L98 50L53 56L50 98L47 56L2 50L47 44Z" fill="none" stroke="#fff0c0" strokeWidth="1.2" opacity="0.72" />
      <circle cx="50" cy="50" r="38" fill="none" stroke="#ffcb71" strokeWidth="1.1" />
    </g>
  ),
};

/* ---------- Spectral Wings: layered translucent feather arcs ---------- */
const spectralWings: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}sw`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6ecff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#79dfff" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      {[0, 1].map((side) => (
        <g key={side} transform={side ? "translate(100 0) scale(-1 1)" : undefined}>
          <path d="M47 65C35 49 20 24 4 21C7 38 18 61 42 75Z" fill={`url(#${u}sw)`} stroke="#b6e8ff" strokeWidth="1" />
          {range(5).map((i) => <path key={i} d={`M43 ${68 - i * 2}Q${28 - i * 4} ${53 - i * 8} ${8 + i * 4} ${25 + i * 7}`} fill="none" stroke="#f8f1ff" strokeWidth="1.1" strokeLinecap="round" />)}
        </g>
      ))}
      <circle className="d-breathe" style={anim(4)} cx="50" cy="50" r="39" fill="none" stroke="#b7dfff" strokeWidth="1" opacity="0.6" />
    </g>
  ),
  Front: () => <circle cx="50" cy="50" r="43.5" fill="none" stroke="#e3f5ff" strokeWidth="0.8" opacity="0.8" />,
};

const RAW_ANIMATED: Record<string, Art> = {
  "orbit-dot": orbitDot,
  "dash-spin": dashSpin,
  "pulse-aura": pulseAura,
  "neon-breathe": neonBreathe,
  "twin-comets": twinComets,
  "sparkle-drift": sparkleDrift,
  "petal-drift": petalDrift,
  "radar-sweep": radarSweep,
  "cog-turn": cogTurn,
  "prism-spin": prismSpin,
  "frost-shards": frostShards,
  "ember-rise": emberRise,
  "bubble-float": bubbleFloat,
  "saturn-ring": saturnRing,
  "lightning-arc": lightningArc,
  "glitch-frame": glitchFrame,
  "aurora-veil": auroraVeil,
  "flame-ring": flameRing,
  vortex,
  eclipse,
  "koi-orbit": koiOrbit,
  "blossom-rain": blossomRain,
  "holo-shield": holoShield,
  starforge,
  "spectral-wings": spectralWings,
};

/** Every animated decoration carries one twinkling Mizaki glint, tucked on the rim in a different spot. */
const GLINT_SPOTS: [number, number][] = [polar(47, 45), polar(47, 315), polar(47, 135), polar(47, 225)];

export const ANIMATED_ART: Record<string, Art> = Object.fromEntries(
  Object.entries(RAW_ANIMATED).map(([id, art], index) => {
    const [x, y] = GLINT_SPOTS[index % GLINT_SPOTS.length];
    const Front: Art["Front"] = (props) => (
      <>
        {art.Front?.(props)}
        <Glint x={x} y={y} s={3.6} twinkle={3.4} />
      </>
    );
    return [id, { ...art, Front }];
  }),
);
