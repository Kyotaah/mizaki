import { arc, polar, range, n2, star4, type Art } from "./geometry";
import { GlowFilter, Glint } from "./parts";

/**
 * The ten still decorations.
 *
 * Each one is built from layered shapes on the shared 100 by 100 canvas (see
 * geometry.ts): a darker outline, a gradient body, one bright highlight and a
 * Mizaki glint. Parts that should sit behind the photo (ears, wings, petals)
 * are in Back, parts that sit on top (rings, crowns) are in Front.
 */

/* ---------- Angel Halo: a golden halo that floats above, in a thin golden ring ---------- */

const haloRing: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff6c2" />
          <stop offset="0.5" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#e39a12" />
        </linearGradient>
        <GlowFilter id={`${u}g`} blur={2.4} />
      </defs>

      <circle cx="50" cy="50" r="40" fill="none" stroke="#ffd23f" strokeWidth="4" opacity="0.4" filter={`url(#${u}g)`} />
      <circle cx="50" cy="50" r="40" fill="none" stroke="#a8730f" strokeWidth="2.8" />
      <circle cx="50" cy="50" r="40" fill="none" stroke={`url(#${u}h)`} strokeWidth="1.7" />

      <ellipse cx="50" cy="7.6" rx="19.5" ry="5.4" fill="none" stroke="#ffd23f" strokeWidth="6" opacity="0.55" filter={`url(#${u}g)`} />
      <ellipse cx="50" cy="7.6" rx="18.6" ry="4.8" fill="none" stroke="#a8730f" strokeWidth="4.6" />
      <ellipse cx="50" cy="7.6" rx="18.6" ry="4.8" fill="none" stroke={`url(#${u}h)`} strokeWidth="3.2" />
      <path d="M33.6 5.6C37 3.4 41.4 2.6 45.6 2.6" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.9" />

      <Glint x={72} y={13.5} s={4.6} />
      <Glint x={14} y={72} s={3} />
    </g>
  ),
};

/* ---------- Brick Ring: a baseplate with toy-brick studs ---------- */

const STUD_COLORS = ["#ff5d5d", "#ffd23f", "#4db3ff", "#58d68d"];

const studRing: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6d7794" />
          <stop offset="1" stopColor="#323a4f" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="42" fill="none" stroke="#1d2233" strokeWidth="10.4" />
      <circle cx="50" cy="50" r="42" fill="none" stroke={`url(#${u}b)`} strokeWidth="8.6" />
      <circle cx="50" cy="50" r="45.6" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.22" />
      {range(12).map((i) => {
        const [x, y] = polar(42, i * 30);
        const color = STUD_COLORS[i % 4];
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle cy="1.5" r="4.5" fill="#000" opacity="0.38" />
            <circle cy="1.1" r="4.4" fill={color} />
            <circle cy="1.1" r="4.4" fill="#000" opacity="0.26" />
            <circle r="4.4" fill={color} />
            <circle r="4.4" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="0.7" />
            <circle r="2.5" fill="#fff" opacity="0.22" />
            <path d="M-2.4 -0.6A2.6 2.6 0 0 1 0.4 -2.6" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.9" />
          </g>
        );
      })}
      <Glint x={85} y={19} s={3.6} />
    </g>
  ),
};

/* ---------- Chrono Bezel: a brushed-steel watch ring with a ruby marker ---------- */

const tickBezel: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}s`} gradientUnits="userSpaceOnUse" x1="8" y1="8" x2="92" y2="92">
          <stop offset="0" stopColor="#f7f9ff" />
          <stop offset="0.25" stopColor="#aeb7cb" />
          <stop offset="0.5" stopColor="#eef1f8" />
          <stop offset="0.75" stopColor="#8993ab" />
          <stop offset="1" stopColor="#d5dbe8" />
        </linearGradient>
        <linearGradient id={`${u}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9aa8" />
          <stop offset="0.5" stopColor="#e5223f" />
          <stop offset="1" stopColor="#8f0f26" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="43" fill="none" stroke="#454e66" strokeWidth="9.8" />
      <circle cx="50" cy="50" r="43" fill="none" stroke={`url(#${u}s)`} strokeWidth="8.4" />
      <circle cx="50" cy="50" r="39.2" fill="none" stroke="#2f3750" strokeWidth="0.8" opacity="0.7" />
      <g strokeLinecap="round">
        {range(60).map((i) => {
          const major = i % 5 === 0;
          const [x0, y0] = polar(major ? 40.2 : 41, i * 6);
          const [x1, y1] = polar(major ? 44.4 : 43.2, i * 6);
          return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={major ? "#b9780c" : "#4f5873"} strokeWidth={major ? 1.5 : 0.7} />;
        })}
      </g>
      <path d="M50 2.6L55.2 8.2L50 14L44.8 8.2Z" fill={`url(#${u}r)`} stroke="#5a0a18" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M50 2.6L55.2 8.2L50 8.2ZM50 2.6L44.8 8.2L50 8.2Z" fill="#fff" opacity="0.38" />
      <Glint x={80} y={80} s={3.6} />
    </g>
  ),
};

/* ---------- Gold Laurel, tied with a ribbon ---------- */

const LEAF = "M0 0C3.8-2.4 4-7.2 0-10C-4-7.2-3.8-2.4 0 0Z";

function LaurelBranch({ id, dark }: { id: string; dark: string }) {
  return (
    <g>
      <path d={arc(41, 52, 174)} fill="none" stroke="#8d5f0b" strokeWidth="1.4" strokeLinecap="round" />
      {range(12).map((i) => {
        const a = 170 - i * 10.2;
        const [x, y] = polar(41, a);
        const s = n2(0.8 + 0.34 * Math.sin((Math.PI * (i + 0.5)) / 12));
        const leaf = { d: LEAF, strokeWidth: 0.6, strokeLinejoin: "round" as const, stroke: "#8d5f0b" };
        return (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
            <path {...leaf} fill={`url(#${id})`} transform={`rotate(${a - 90 + 40})`} />
            <path {...leaf} fill={dark} transform={`rotate(${a - 90 - 40})`} />
            <path d="M0 -1.4C1.3 -3.2 1.3 -5.4 0 -7.4" fill="none" stroke="#fff" strokeWidth="0.55" strokeLinecap="round" opacity="0.7" transform={`rotate(${a - 90 + 40})`} />
          </g>
        );
      })}
      {[1, 4, 7, 10].map((i) => {
        const [x, y] = polar(37, 170 - i * 10.2 - 3);
        return <circle key={i} cx={x} cy={y} r="1.35" fill="#e5223f" stroke="#7a0f20" strokeWidth="0.4" />;
      })}
    </g>
  );
}

const laurel: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0b8" />
          <stop offset="1" stopColor="#eab12f" />
        </linearGradient>
        <linearGradient id={`${u}k`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff6b7d" />
          <stop offset="1" stopColor="#b3162f" />
        </linearGradient>
      </defs>
      <LaurelBranch id={`${u}l`} dark="#d39a1f" />
      <g transform="translate(100 0) scale(-1 1)">
        <LaurelBranch id={`${u}l`} dark="#d39a1f" />
      </g>
      <g strokeLinejoin="round" stroke="#6a0d1c" strokeWidth="0.7">
        <path d="M48.5 93.5L43 99.6L47.6 98.4L49 100.4Z" fill={`url(#${u}k)`} />
        <path d="M51.5 93.5L57 99.6L52.4 98.4L51 100.4Z" fill={`url(#${u}k)`} />
        <path d="M50 92.4C45 86.6 38.6 87.6 38 92C38.6 96.4 45 96.4 50 92.4Z" fill={`url(#${u}k)`} />
        <path d="M50 92.4C55 86.6 61.4 87.6 62 92C61.4 96.4 55 96.4 50 92.4Z" fill={`url(#${u}k)`} />
        <circle cx="50" cy="92.4" r="2.5" fill="#d91f3d" />
      </g>
      <path d="M41 89.6C43.4 88.6 45.4 89.2 47 90.6" fill="none" stroke="#fff" strokeWidth="0.8" strokeLinecap="round" opacity="0.7" />
      <Glint x={90} y={44} s={3.4} />
    </g>
  ),
};

/* ---------- Petal Bloom: the photo sits in the middle of a flower ---------- */

const PETAL = "M50 50C36 40 38 12 50 1C62 12 64 40 50 50Z";

const petalBloom: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2709f" />
          <stop offset="0.55" stopColor="#ffb3d1" />
          <stop offset="1" stopColor="#ffe0ee" />
        </linearGradient>
        <linearGradient id={`${u}q`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd6e7" />
          <stop offset="1" stopColor="#fff2f8" />
        </linearGradient>
      </defs>
      {range(8).map((i) => (
        <path
          key={`b${i}`}
          d={PETAL}
          transform={`rotate(${i * 45 + 22.5} 50 50) translate(50 50) scale(0.88) translate(-50 -50)`}
          fill={`url(#${u}q)`}
          stroke="#e98bb3"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
      ))}
      {range(8).map((i) => (
        <g key={`a${i}`} transform={`rotate(${i * 45} 50 50)`}>
          <path d={PETAL} fill={`url(#${u}p)`} stroke="#d4527f" strokeWidth="0.75" strokeLinejoin="round" />
          <path d="M50 40C50 28 50 16 50 6" fill="none" stroke="#d4527f" strokeWidth="0.5" strokeLinecap="round" opacity="0.5" />
          <path d="M45.4 22C45 15 47 9 49.4 4.6" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.8" />
        </g>
      ))}
    </g>
  ),
  Front: ({ u }) => (
    <g>
      <circle cx="50" cy="50" r="37.2" fill="none" stroke="#c9507c" strokeWidth="2.6" opacity="0.45" />
      <circle cx="50" cy="50" r="37" fill="none" stroke="#ffe3ee" strokeWidth="1.7" />
      {range(24).map((i) => {
        const [x0, y0] = polar(37.4, i * 15 + 7.5);
        const [x1, y1] = polar(40.4, i * 15 + 7.5);
        return (
          <g key={i}>
            <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#c9871a" strokeWidth="0.6" strokeLinecap="round" />
            <circle cx={x1} cy={y1} r="0.95" fill="#ffd23f" stroke="#c9871a" strokeWidth="0.3" />
          </g>
        );
      })}
      <Glint x={86} y={22} s={3.6} />
      <defs>
        <linearGradient id={`${u}z`} />
      </defs>
    </g>
  ),
};

/* ---------- Cat Ears: ginger ears with a pink inside ---------- */

function Ear({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path
        d="M13.6 39C9.4 25.6 11.6 10.6 18.6 0.6C28.6 3.2 38.6 8.6 47 16.4L41.6 43Z"
        fill={`url(#${u}f)`}
        stroke="#6b3412"
        strokeWidth="1.5"
      />
      <path
        d="M19.6 35.4C17.6 25.6 18.8 15 22.8 7.6C30 10.2 36.4 14.2 41.4 19.8L37.4 38.6Z"
        fill={`url(#${u}i)`}
        stroke="#b4506b"
        strokeWidth="0.9"
      />
      <path d="M24 29C26.4 25 29.4 22 33.4 19.8" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.6" />
      <path d="M24.6 34.4C27.4 31.4 30.4 29.4 34 27.8" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.5" />
      <path d="M12.6 29C11.6 21.6 13.4 12.6 18 6.6" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.65" />
      <path d="M40 41C39 36 37.6 32.6 35 29.6" fill="none" stroke="#9a4a1c" strokeWidth="0.8" opacity="0.5" />
    </g>
  );
}

const catEars: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffc383" />
          <stop offset="1" stopColor="#e5792f" />
        </linearGradient>
        <linearGradient id={`${u}i`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd5de" />
          <stop offset="1" stopColor="#f08aa4" />
        </linearGradient>
      </defs>
      <Ear u={u} />
      <g transform="translate(100 0) scale(-1 1)">
        <Ear u={u} />
      </g>
    </g>
  ),
  Front: () => (
    <g>
      <circle cx="50" cy="50" r="36.6" fill="none" stroke="#e5792f" strokeWidth="1.8" opacity="0.9" />
      <circle cx="50" cy="50" r="36.6" fill="none" stroke="#fff" strokeWidth="0.6" opacity="0.4" />
      <Glint x={14} y={8} s={3.4} />
    </g>
  ),
};

/* ---------- Mizaki Stars: our signature, a ring of four-point stars ---------- */

const mizakiStars: Art = {
  Front: ({ u }) => (
    <g strokeLinejoin="round">
      <defs>
        <linearGradient id={`${u}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="var(--accent)" />
          <stop offset="1" stopColor="#6d4bd8" />
        </linearGradient>
        <GlowFilter id={`${u}g`} blur={2.2} />
      </defs>

      <circle cx="50" cy="50" r="41" fill="none" stroke="var(--accent)" strokeWidth="3.4" opacity="0.4" filter={`url(#${u}g)`} />
      <circle cx="50" cy="50" r="41" fill="none" stroke="#4a2fa0" strokeWidth="2.2" opacity="0.55" />
      <circle cx="50" cy="50" r="41" fill="none" stroke={`url(#${u}m)`} strokeWidth="1.2" />

      {range(8).map((i) => {
        const big = i % 2 === 0;
        const [x, y] = polar(big ? 43 : 41, i * 45);
        const s = big ? 9.4 : 5.2;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d={star4(s + 1.2)} fill="#2c1a6e" opacity="0.45" transform="translate(0 0.9)" />
            <path d={star4(s)} fill={`url(#${u}m)`} stroke="#3b258f" strokeWidth="0.7" />
            <path d={star4(s * 0.45)} fill="#fff" opacity="0.85" />
          </g>
        );
      })}
      {range(8).map((i) => {
        const [x, y] = polar(41, i * 45 + 22.5);
        return <circle key={i} cx={x} cy={y} r="1.3" fill="#fff" stroke="#3b258f" strokeWidth="0.5" />;
      })}
    </g>
  ),
};

/* ---------- Angel Wings: three tiers of layered feathers ---------- */

const feather = (length: number, width: number) =>
  `M0 0C${width} ${-length * 0.2} ${n2(width * 1.1)} ${-length * 0.78} 0 ${-length}C${n2(-width * 1.1)} ${-length * 0.78} ${-width} ${-length * 0.2} 0 0Z`;

const WING_ANGLES = [-12, -26, -40, -54, -68, -82, -96, -110];
const WING_LENGTHS = [40, 45, 48, 49, 48, 45, 40, 33];

function Wing({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" transform="translate(37 60) scale(1.08)">
      {WING_ANGLES.map((a, i) => (
        <g key={`p${a}`} transform={`rotate(${a})`}>
          <path d={feather(WING_LENGTHS[i], 5.4)} fill={`url(#${u}w)`} stroke="#7d93c9" strokeWidth="0.8" />
          <path d={`M0 -3L0 ${-WING_LENGTHS[i] * 0.84}`} stroke="#9fb3e0" strokeWidth="0.55" strokeLinecap="round" opacity="0.8" />
        </g>
      ))}
      {WING_ANGLES.map((a, i) => (
        <g key={`s${a}`} transform={`rotate(${a + 7})`}>
          <path d={feather(WING_LENGTHS[i] * 0.66, 4.8)} fill={`url(#${u}v)`} stroke="#8ea3d4" strokeWidth="0.7" />
        </g>
      ))}
      {WING_ANGLES.slice(0, 7).map((a, i) => (
        <g key={`c${a}`} transform={`rotate(${a + 3})`}>
          <path d={feather(WING_LENGTHS[i] * 0.36, 3.8)} fill="#fff" stroke="#a6b8e0" strokeWidth="0.6" />
        </g>
      ))}
    </g>
  );
}

const featherWings: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}w`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#b3caf5" />
        </linearGradient>
        <linearGradient id={`${u}v`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dbe7fc" />
        </linearGradient>
        <GlowFilter id={`${u}g`} blur={4} />
      </defs>
      <ellipse cx="14" cy="40" rx="17" ry="24" fill="#8fb2ff" opacity="0.4" filter={`url(#${u}g)`} />
      <ellipse cx="86" cy="40" rx="17" ry="24" fill="#8fb2ff" opacity="0.4" filter={`url(#${u}g)`} />
      <Wing u={u} />
      <g transform="translate(100 0) scale(-1 1)">
        <Wing u={u} />
      </g>
    </g>
  ),
  Front: () => <Glint x={7} y={22} s={3.6} />,
};

/* ---------- Regal Crown ---------- */

const regalCrown: Art = {
  Front: ({ u }) => (
    <g strokeLinejoin="round" transform="translate(0 2.4)">
      <defs>
        <linearGradient id={`${u}c`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0b0" />
          <stop offset="0.5" stopColor="#f5c231" />
          <stop offset="1" stopColor="#c4850d" />
        </linearGradient>
        <linearGradient id={`${u}v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d4324f" />
          <stop offset="1" stopColor="#7f1226" />
        </linearGradient>
        <radialGradient id={`${u}e`} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.4" stopColor="#f2f0ff" />
          <stop offset="1" stopColor="#b9b4d8" />
        </radialGradient>
      </defs>
      <ellipse cx="50" cy="21.4" rx="23" ry="2.4" fill="#000" opacity="0.28" />
      <path d="M27.6 19L25.4 5.2L38.4 12.2L50 1.6L61.6 12.2L74.6 5.2L72.4 19Z" fill={`url(#${u}c)`} stroke="#8d5f0b" strokeWidth="1" />
      <path d="M31.4 17.4L30 9.6L38.8 15.2L50 6.4L61.2 15.2L70 9.6L68.6 17.4Z" fill={`url(#${u}v)`} stroke="#5f0c1c" strokeWidth="0.5" />
      <path d="M31.2 17C34 15.6 36.4 14.4 38 13" fill="none" stroke="#fff" strokeWidth="0.6" opacity="0.35" strokeLinecap="round" />
      <rect x="27" y="14.6" width="46" height="6.4" rx="2.2" fill={`url(#${u}c)`} stroke="#8d5f0b" strokeWidth="1" />
      <path d="M29.6 16.4H70.4" stroke="#fffbe6" strokeWidth="0.8" strokeLinecap="round" opacity="0.85" />
      {[36.4, 43.2, 50, 56.8, 63.6].map((x, i) => (
        <path key={x} d={`M${x} 17.2l1.6 1.6L${x} 20.4l-1.6-1.6z`} fill={i === 2 ? "#ff4d6a" : i % 2 ? "#6bd0ff" : "#fff7d6"} stroke="#7a5208" strokeWidth="0.4" />
      ))}
      {[25.4, 50, 74.6].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy={i === 1 ? 1.6 : 5.2} r="2.5" fill={`url(#${u}e)`} stroke="#7d789e" strokeWidth="0.5" />
          <circle cx={x - 0.7} cy={(i === 1 ? 1.6 : 5.2) - 0.8} r="0.7" fill="#fff" />
        </g>
      ))}
      <Glint x={66} y={9.4} s={3.2} />
    </g>
  ),
};

/* ---------- Ember Horns: curved horns that glow from base to tip ---------- */

const HORN = "M31 24C21 20 15.4 11 17.4 -1C26.4 3.6 35 8.4 43 15.4Z";

function Horn({ u }: { u: string }) {
  return (
    <g strokeLinejoin="round" strokeLinecap="round">
      <path d={HORN} fill={`url(#${u}e)`} stroke="#3d0a12" strokeWidth="1.2" />
      <path d="M30 20C23.6 16.6 19.8 10.6 20 3" fill="none" stroke="#ffe0b4" strokeWidth="1.2" opacity="0.75" />
      <path d="M36.4 17.8C33.4 16.8 30.6 15 28.4 12.6" fill="none" stroke="#3d0a12" strokeWidth="0.8" opacity="0.5" />
      <path d="M32 21.4C28.8 20.6 26 18.6 24 16" fill="none" stroke="#3d0a12" strokeWidth="0.8" opacity="0.4" />
      <path d="M38.6 15.6C35.4 14.4 32.6 12.4 30.4 9.6" fill="none" stroke="#3d0a12" strokeWidth="0.8" opacity="0.45" />
    </g>
  );
}

const emberHorns: Art = {
  Front: ({ u }) => (
    <g transform="translate(0 5) translate(50 22) scale(1.18) translate(-50 -22)">
      <defs>
        <linearGradient id={`${u}e`} x1="0.8" y1="1" x2="0.1" y2="0">
          <stop offset="0" stopColor="#6b1020" />
          <stop offset="0.5" stopColor="#d9462a" />
          <stop offset="1" stopColor="#ffc46a" />
        </linearGradient>
        <GlowFilter id={`${u}g`} blur={2.2} />
      </defs>
      <ellipse cx="22" cy="7" rx="7" ry="9" fill="#ff7a2f" opacity="0.5" filter={`url(#${u}g)`} />
      <ellipse cx="78" cy="7" rx="7" ry="9" fill="#ff7a2f" opacity="0.5" filter={`url(#${u}g)`} />
      <Horn u={u} />
      <g transform="translate(100 0) scale(-1 1)">
        <Horn u={u} />
      </g>
      <Glint x={50} y={5} s={3} />
    </g>
  ),
};


/* ---------- Crystal Crown: faceted, hand-drawn prism points ---------- */
const crystalCrown: Art = {
  Front: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}cc`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f5fcff" />
          <stop offset="0.5" stopColor="#91d8ff" />
          <stop offset="1" stopColor="#7771ff" />
        </linearGradient>
      </defs>
      <path d="M9 36L20 42L28 25L39 39L50 8L61 39L73 25L80 42L91 36L84 54L16 54Z" fill="#425c99" stroke="#b8eaff" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M9 36L20 42L28 25L39 39L50 8L61 39L73 25L80 42L91 36L84 54L16 54Z" fill={`url(#${u}cc)`} opacity="0.94" />
      <path d="M50 8L50 52M28 25L39 39L43 52M73 25L61 39L57 52M9 36L30 47L16 54M91 36L70 47L84 54" fill="none" stroke="#fff" strokeOpacity="0.72" strokeWidth="1.1" />
      <circle cx="50" cy="8" r="2.3" fill="#fff" />
      <Glint x={78} y={28} s={4.2} />
    </g>
  ),
};

/* ---------- Cloud Puffs: a soft cloud ring with tiny droplets ---------- */
const cloudPuffs: Art = {
  Back: ({ u }) => (
    <g>
      <defs>
        <linearGradient id={`${u}cl`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#8ac9ff" />
        </linearGradient>
      </defs>
      {range(8).map((i) => {
        const [x, y] = polar(43.5, i * 45 + 22.5);
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <ellipse rx="7.2" ry="5.8" fill={`url(#${u}cl)`} stroke="#81bde8" strokeWidth="0.8" />
            <circle cx="-3.2" cy="-2.3" r="3.4" fill="#fff" />
            <circle cx="2.4" cy="-2.6" r="4.1" fill="#f6fcff" />
          </g>
        );
      })}
    </g>
  ),
  Front: () => (
    <g fill="none" stroke="#c5ecff" strokeWidth="1.1">
      {range(8).map((i) => {
        const [x, y] = polar(47, i * 45);
        return <path key={i} d={`M${x} ${y - 1.8}q2 -2 3.2 0q-1.4 2.2 -3.2 3.6q-1.6 -1.4 -3 -3.6q1.2 -2 3 0Z`} fill="#bce7ff" stroke="#fff" />;
      })}
    </g>
  ),
};

/* ---------- Pixel Crown: a crisp 8-bit inspired crown ---------- */
const pixelCrown: Art = {
  Front: () => (
    <g>
      <path d="M13 30H23V20H32V30H41V14H50V5H59V14H68V30H77V20H86V30H92V48H8V30Z" fill="#313c68" stroke="#9eabff" strokeWidth="1.2" strokeLinejoin="miter" />
      <path d="M16 33H84V44H16Z" fill="#8b91ff" />
      <path d="M24 24H30V30H24ZM43 17H48V27H43ZM52 17H57V27H52ZM70 24H76V30H70Z" fill="#fff4a8" />
      <path d="M12 48H88V54H12Z" fill="#f2c35e" />
      {[[22,39],[38,39],[54,39],[70,39]].map(([x,y]) => <rect key={x} x={x} y={y} width="5" height="5" fill="#e9fbff" />)}
      <Glint x={84} y={22} s={3.6} />
    </g>
  ),
};

/* ---------- Constellation Ring: connected stars around the avatar ---------- */
const constellationRing: Art = {
  Front: () => (
    <g fill="none" stroke="#9dc8ff" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="50" cy="50" r="44.2" strokeDasharray="1.5 3.6" opacity="0.75" />
      <path d="M19 25L34 15L48 23L68 13L82 29L76 49L88 68L66 81L49 73L28 87L13 66L23 49Z" stroke="#b8a2ff" strokeOpacity="0.8" />
      {[[19,25],[34,15],[48,23],[68,13],[82,29],[76,49],[88,68],[66,81],[49,73],[28,87],[13,66],[23,49]].map(([x,y],i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M0 -4L1.2 -1.2L4 0L1.2 1.2L0 4L-1.2 1.2L-4 0L-1.2 -1.2Z" fill="#f6fbff" stroke="#92caff" />
        </g>
      ))}
    </g>
  ),
};

/* ---------- Ribbon Frame: layered enamel ribbon flowing around the rim ---------- */
const ribbonFrame: Art = {
  Back: () => (
    <g fill="none" strokeLinecap="round">
      <path d="M12 69C5 54 15 36 29 33C39 31 44 40 50 39C57 38 63 28 74 32C90 38 94 57 84 72" stroke="#7b326c" strokeWidth="7" />
      <path d="M12 69C5 54 15 36 29 33C39 31 44 40 50 39C57 38 63 28 74 32C90 38 94 57 84 72" stroke="#f19ac7" strokeWidth="4.2" />
      <path d="M18 81L28 87L26 73L20 68ZM82 81L72 87L74 73L80 68Z" fill="#f2a4ce" stroke="#8d477c" strokeWidth="1.2" />
    </g>
  ),
  Front: () => (
    <g fill="none" strokeLinecap="round">
      <path d="M10 27C29 11 39 23 50 27C62 31 73 12 90 27" stroke="#7b326c" strokeWidth="5.5" />
      <path d="M10 27C29 11 39 23 50 27C62 31 73 12 90 27" stroke="#ffd0e8" strokeWidth="2.2" />
      <path d="M50 23L56 29L50 35L44 29Z" fill="#fff0f8" stroke="#be5a91" strokeWidth="1" />
      <Glint x={50} y={28} s={3.8} />
    </g>
  ),
};

export const STATIC_ART: Record<string, Art> = {
  "halo-ring": haloRing,
  "stud-ring": studRing,
  "tick-bezel": tickBezel,
  laurel,
  "petal-bloom": petalBloom,
  "cat-ears": catEars,
  "mizaki-stars": mizakiStars,
  "feather-wings": featherWings,
  "regal-crown": regalCrown,
  "ember-horns": emberHorns,
  "crystal-crown": crystalCrown,
  "cloud-puffs": cloudPuffs,
  "pixel-crown": pixelCrown,
  "constellation-ring": constellationRing,
  "ribbon-frame": ribbonFrame,
};
