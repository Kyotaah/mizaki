import type { CSSProperties } from "react";
import { star4 } from "./geometry";

/**
 * Small pieces every decoration borrows, so the whole set shares one finish.
 *
 * The finish is "glass sticker": a darker outline, a gradient body and one
 * bright highlight. The Glint is the Mizaki signature, the same four-point
 * sparkle as on the Rozaki coin, tucked into every decoration.
 */

/** The Mizaki glint: a four-point sparkle with a soft halo. Pass `twinkle` for the animated sets. */
export function Glint({ x, y, s = 4, twinkle = 0 }: { x: number; y: number; s?: number; twinkle?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={twinkle ? "d-twinkle" : undefined} style={twinkle ? ({ "--t": `${twinkle}s`, "--d": `${(x + y) % 1.7}s` } as CSSProperties) : undefined}>
        <circle r={s * 0.62} fill="#fff" opacity="0.32" />
        <path d={star4(s)} fill="#fff" stroke="#6a5a9a" strokeOpacity="0.55" strokeWidth="0.35" strokeLinejoin="round" />
        <path d={star4(s * 0.42)} transform="rotate(45)" fill="#fff" opacity="0.9" />
      </g>
    </g>
  );
}

/** A soft blur, for glows behind a shape. Use the returned id in `filter={`url(#${id})`}`. */
export function GlowFilter({ id, blur = 2 }: { id: string; blur?: number }) {
  return (
    <filter id={id} x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation={blur} />
    </filter>
  );
}
