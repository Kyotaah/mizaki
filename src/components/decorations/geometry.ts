import type { CSSProperties, ReactNode } from "react";

/**
 * Shared drawing helpers for avatar decorations.
 *
 * Every decoration is drawn on a 100 by 100 canvas. The avatar sits in the
 * middle with a radius of 36, so there are 14 units of room around it. Angles
 * start at the top and run clockwise, like a clock face.
 */

export type ArtProps = { u: string };

/** A decoration has an optional layer behind the avatar and an optional one in front of it. */
export type Art = {
  Back?: (props: ArtProps) => ReactNode;
  Front?: (props: ArtProps) => ReactNode;
};

export type Pt = [number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;
export const n2 = (value: number) => Math.round(value * 100) / 100;

export const AVATAR_R = 36;

export function polar(r: number, deg: number): Pt {
  return [n2(50 + r * Math.sin(rad(deg))), n2(50 - r * Math.cos(rad(deg)))];
}

export const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/** An open arc, clockwise from one angle to another. */
export function arc(r: number, from: number, to: number): string {
  const [x0, y0] = polar(r, from);
  const [x1, y1] = polar(r, to);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M${x0} ${y0}A${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

/** A slice of a ring between two radii and two angles. */
export function sector(r1: number, r2: number, from: number, to: number): string {
  const [ax, ay] = polar(r2, from);
  const [bx, by] = polar(r2, to);
  const [cx, cy] = polar(r1, to);
  const [dx, dy] = polar(r1, from);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M${ax} ${ay}A${r2} ${r2} 0 ${large} 1 ${bx} ${by}L${cx} ${cy}A${r1} ${r1} 0 ${large} 0 ${dx} ${dy}Z`;
}

export function circlePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
}

/** A filled ribbon that follows a line of points and thins out from w0 to w1. */
export function taper(points: Pt[], w0: number, w1: number): string {
  const left: Pt[] = [];
  const right: Pt[] = [];

  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const t = points.length > 1 ? i / (points.length - 1) : 0;
    const half = (w0 + (w1 - w0) * t) / 2;
    left.push([n2(p[0] - dy * half), n2(p[1] + dx * half)]);
    right.push([n2(p[0] + dy * half), n2(p[1] - dx * half)]);
  });

  const outline = [...left, ...right.reverse()];
  return `M${outline.map((p) => p.join(" ")).join("L")}Z`;
}

/** A four-point sparkle centred on the origin. */
export function star4(s: number): string {
  const k = n2(s * 0.16);
  return `M0 ${-s}Q${k} ${-k} ${s} 0Q${k} ${k} 0 ${s}Q${-k} ${k} ${-s} 0Q${-k} ${-k} 0 ${-s}Z`;
}

/** Sets the length and the starting offset of a CSS animation from the stylesheet. */
export const anim = (seconds: number, delay = 0): CSSProperties =>
  ({ "--t": `${seconds}s`, "--d": `${delay}s` }) as CSSProperties;
