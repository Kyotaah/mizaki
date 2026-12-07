import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import "./MessageInteractions.css";

export type MessageAction = {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onSelect: () => void;
};

type Props = {
  children: ReactNode;
  actions: MessageAction[];
  className?: string;
  id?: string;
};

/**
 * Shared message surface: desktop context-click, Android long-press and an
 * accessible More button all open the same MIZAKI action menu.
 */
export function MessageInteractions({ children, actions, className = "", id }: Props) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);

  function cancelHold() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    start.current = null;
  }

  function showAt(x: number, y: number) {
    const width = Math.min(232, window.innerWidth - 24);
    const height = Math.min(360, window.innerHeight - 24);
    setPosition({
      left: Math.max(12, Math.min(x - width + 28, window.innerWidth - width - 12)),
      top: Math.max(12, Math.min(y + 10, window.innerHeight - height - 12)),
    });
    setOpen(true);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    start.current = { x: event.clientX, y: event.clientY };
    held.current = false;
    timer.current = window.setTimeout(() => {
      held.current = true;
      showAt(event.clientX, event.clientY);
      if ("vibrate" in navigator) navigator.vibrate?.(8);
    }, 480);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const distance = Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y);
    if (distance > 12) cancelHold();
  }

  function handlePointerUp() {
    cancelHold();
    if (held.current) {
      window.setTimeout(() => { held.current = false; }, 0);
    }
  }

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <div
      id={id}
      className={`message-interaction ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={cancelHold}
      onContextMenu={(event) => {
        event.preventDefault();
        showAt(event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          showAt(rect.right, rect.top);
        }
      }}
    >
      {children}
      <button
        type="button"
        className="message-interaction-trigger"
        aria-label="Message actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          if (held.current) {
            event.preventDefault();
            held.current = false;
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          if (open) setOpen(false);
          else showAt(rect.right, rect.bottom);
        }}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <>
          <button type="button" className="message-menu-backdrop" aria-label="Close message actions" onClick={() => setOpen(false)} />
          <div className="message-action-menu" style={{ left: position.left, top: position.top }} role="menu" aria-label="Message actions">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                className={`message-action-item ${action.danger ? "is-danger" : ""}`}
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
              >
                <span aria-hidden="true">{action.icon}</span>
                {action.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
