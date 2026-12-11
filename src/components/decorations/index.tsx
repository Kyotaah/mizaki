import { useId, type ReactNode } from "react";
import { ANIMATED_ART } from "./art-animated";
import { STATIC_ART } from "./art-static";
import { EXTRA_ART } from "./art-extra";
import { star4, type Art } from "./geometry";

export { DECORATIONS, decorationInfo } from "./catalog";
export type { DecorationInfo, DecorationKind } from "./catalog";
export { ProfileAura, profileTone } from "./ProfileAura";

const ART: Record<string, Art> = { ...STATIC_ART, ...ANIMATED_ART, ...EXTRA_ART };

export function hasDecoration(id: string | null | undefined): id is string {
  return Boolean(id && ART[id]);
}

type DecoratedAvatarProps = {
  /** Decoration id, or nothing for a plain avatar. */
  decoration?: string | null;
  /** Width and height of the avatar itself, in pixels. The artwork sits around it. */
  size: number;
  children: ReactNode;
  className?: string;
  as?: "span" | "div";
  /** Lay out as a block, for avatars that already sit in their own box (profile pages). */
  block?: boolean;
  /** Set to false to freeze the animation. */
  live?: boolean;
};

/**
 * Puts a decoration around any avatar. Part of the artwork sits behind the
 * photo (wings, petals, flames) and part in front (crowns, rings), so the photo
 * always looks like it is inside the decoration.
 */
export function DecoratedAvatar({ decoration, size, children, className = "", as: Tag = "span", block = false, live = true }: DecoratedAvatarProps) {
  const art = decoration ? ART[decoration] : undefined;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  return (
    <Tag
      className={`deco-avatar ${block ? "deco-block" : ""} ${className}`.trim()}
      style={{ width: size, height: size }}
      data-live={live ? "true" : "false"}
      data-deco={art ? decoration : undefined}
    >
      {art?.Back && (
        <svg className="deco-svg deco-back" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <art.Back u={`${uid}b`} />
        </svg>
      )}
      {children}
      {art?.Front && (
        <svg className="deco-svg deco-front" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <art.Front u={`${uid}f`} />
        </svg>
      )}
    </Tag>
  );
}

/** The Rozaki coin: gold, with a four-point sparkle struck into the middle. */
export function RozakiCoin({ size = 18, className = "" }: { size?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");

  return (
    <svg className={`rozaki-coin ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}c`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#ffeaa8" />
          <stop offset="0.55" stopColor="#f6bb30" />
          <stop offset="1" stopColor="#d58a10" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.6" fill={`url(#${uid}c)`} stroke="#b9770e" strokeWidth="1" />
      <circle cx="12" cy="12" r="8" fill="none" stroke="#fff3c4" strokeOpacity="0.8" strokeWidth="0.9" />
      <path d={star4(5.4)} transform="translate(12 12)" fill="#a8660a" />
      <path d={star4(2.6)} transform="translate(12 12)" fill="#ffe9a0" />
      <path d="M6.3 8.2A7 7 0 0 1 10 5.3" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}
