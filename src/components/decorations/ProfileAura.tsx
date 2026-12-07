import type { CSSProperties } from "react";
import { star4 } from "./geometry";
import { decorationInfo } from "./catalog";

/** Where the glints sit on the cover, as percentages, plus their size. */
const SPOTS: [number, number, number][] = [
  [56, 24, 8],
  [71, 64, 5],
  [83, 22, 10],
  [92, 68, 6],
  [45, 70, 4.5],
  [65, 42, 4],
  [32, 26, 5.5],
];

/** The tone of the decoration being worn, or nothing. Set it on the profile card so everything inside can use `var(--tone)`. */
export function profileTone(decoration: string | null | undefined): CSSProperties | undefined {
  const info = decorationInfo(decoration);
  return info ? ({ "--tone": info.tone } as CSSProperties) : undefined;
}

/**
 * The profile's share of a decoration: a glow in the decoration's colour and a
 * few Mizaki glints across the cover. Animated decorations make it breathe.
 */
export function ProfileAura({ decoration }: { decoration: string | null | undefined }) {
  const info = decorationInfo(decoration);
  if (!info) return null;

  return (
    <div className={`profile-aura ${info.kind === "animated" ? "is-live" : ""}`} aria-hidden="true">
      <span className="profile-aura-glow" />
      {SPOTS.map(([x, y, size], i) => (
        <svg
          key={i}
          className="profile-aura-star"
          style={{ left: `${x}%`, top: `${y}%`, width: size * 2, height: size * 2, animationDelay: `${-i * 0.7}s` }}
          viewBox="-10 -10 20 20"
          focusable="false"
        >
          <path d={star4(9)} fill="#fff" />
          <path d={star4(3.6)} transform="rotate(45)" fill="#fff" opacity="0.9" />
        </svg>
      ))}
    </div>
  );
}
