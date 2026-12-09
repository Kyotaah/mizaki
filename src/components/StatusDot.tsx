import type { ReactNode } from "react";
import type { ShownStatus } from "../lib/discord";
import { statusLabel } from "../lib/discord";

/** A small drawn status mark: green dot, yellow moon, red bar-in-circle, grey ring. */
export function StatusDot({ status, size = 12, label = true }: { status: ShownStatus; size?: number; label?: boolean }) {
  return (
    <span
      className={`pdot is-${status}`}
      style={{ width: size, height: size }}
      role={label ? "img" : undefined}
      aria-label={label ? statusLabel(status) : undefined}
      aria-hidden={label ? undefined : true}
    />
  );
}

/** Puts a status mark on the bottom-right corner of whatever avatar is inside. */
export function WithStatus({ status, size = 12, children }: { status: ShownStatus; size?: number; children: ReactNode }) {
  return (
    <span className="with-status">
      {children}
      <span className="with-status-dot"><StatusDot status={status} size={size} /></span>
    </span>
  );
}
