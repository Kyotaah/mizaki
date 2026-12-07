import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, Plus } from "lucide-react";
import "./MessageInteractions.css";

export type MessageAction = {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onSelect: () => void;
};

type InteractionLayout = {
  spotlight: { left: number; top: number; width: number; height: number };
  reaction: { left: number; top: number };
  actions: { left: number; top: number };
};

type Props = {
  children: ReactNode;
  actions: MessageAction[];
  onReact: (emoji: string) => void;
  className?: string;
  id?: string;
};

const QUICK_REACTIONS = ["❤️", "😂", "😮", "😢", "🙏", "🔥"];

/**
 * Instagram-style message hold interaction.
 * Touch: hold a bubble to spotlight it, show quick reactions and an anchored action card.
 * Desktop: right-click, keyboard context-menu key, or the hover-only More control.
 */
export function MessageInteractions({
  children,
  actions,
  onReact,
  className = "",
  id,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const [layout, setLayout] = useState<InteractionLayout | null>(null);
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

  const dismiss = useCallback(() => {
    if (!open || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setLayout(null);
      setClosing(false);
      closingRef.current = false;
      closeTimer.current = null;
    }, 180);
  }, [open]);

  function showInteraction() {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closingRef.current = false;
    setClosing(false);
    const root = rootRef.current;
    if (!root) return;

    const rect = root.getBoundingClientRect();
    const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const margin = 12;
    const actionWidth = Math.min(276, viewportWidth - margin * 2);
    const reactionWidth = Math.min(326, viewportWidth - margin * 2);
    const reactionHeight = 52;
    const actionHeight = Math.min(
      actions.length * 48 + 16,
      Math.max(150, Math.floor(viewportHeight * 0.48))
    );
    const ownMessage =
      root.classList.contains("mine") || Boolean(root.closest(".msg-group.mine"));

    const clamp = (value: number, min: number, max: number) =>
      Math.max(min, Math.min(value, Math.max(min, max)));

    const actionLeft = clamp(
      ownMessage ? rect.right - actionWidth : rect.left,
      margin,
      viewportWidth - actionWidth - margin
    );
    const reactionLeft = clamp(
      ownMessage ? rect.right - reactionWidth : rect.left,
      margin,
      viewportWidth - reactionWidth - margin
    );

    const reactionsFitAbove = rect.top >= reactionHeight + margin + 8;
    const reactionTop = reactionsFitAbove
      ? rect.top - reactionHeight - 8
      : clamp(rect.bottom + 8, margin, viewportHeight - reactionHeight - margin);

    const actionsFitBelow = rect.bottom + actionHeight + 10 <= viewportHeight - margin;
    const actionTop = actionsFitBelow
      ? rect.bottom + 10
      : reactionsFitAbove
        ? Math.max(margin, reactionTop - actionHeight - 8)
        : Math.max(margin, rect.top - actionHeight - 8);

    setLayout({
      spotlight: {
        left: Math.max(0, rect.left - 3),
        top: Math.max(0, rect.top - 3),
        width: rect.width + 6,
        height: rect.height + 6,
      },
      reaction: { left: reactionLeft, top: reactionTop },
      actions: { left: actionLeft, top: actionTop },
    });
    setOpen(true);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    if (event.button !== 0) return;

    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select, [contenteditable='true']")) return;

    start.current = { x: event.clientX, y: event.clientY };
    held.current = false;
    timer.current = window.setTimeout(() => {
      held.current = true;
      showInteraction();
      if ("vibrate" in navigator) navigator.vibrate?.(10);
    }, 430);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return;
    const distance = Math.hypot(
      event.clientX - start.current.x,
      event.clientY - start.current.y
    );
    if (distance > 11) cancelHold();
  }

  function handlePointerUp() {
    cancelHold();
    if (held.current) {
      window.setTimeout(() => { held.current = false; }, 500);
    }
  }

  function handlePointerCancel() {
    cancelHold();
    held.current = false;
  }

  function handleClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!held.current) return;
    event.preventDefault();
    event.stopPropagation();
    held.current = false;
  }

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!open) return;

    const close = () => dismiss();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const closeOnScroll = close;
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, [open, dismiss]);

  const reactAction = actions.find((action) => action.id === "react");

  return (
    <div
      ref={rootRef}
      id={id}
      className={`message-interaction ${open ? "is-interacting" : ""} ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onClickCapture={handleClickCapture}
      onContextMenu={(event) => {
        event.preventDefault();
        showInteraction();
      }}
      onKeyDown={(event) => {
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          event.preventDefault();
          showInteraction();
        }
      }}
      tabIndex={0}
      aria-label="Message. Hold or open the context menu for actions."
    >
      {children}

      <button
        type="button"
        className="message-interaction-trigger"
        aria-label="Message actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            if (!closing) dismiss();
          } else {
            showInteraction();
          }
        }}
      >
        <MoreHorizontal size={17} />
      </button>

      {open && layout && createPortal(
        <>
          <button
            type="button"
            className={`message-hold-dismiss ${closing ? "is-closing" : ""}`}
            aria-label="Close message actions"
            onClick={dismiss}
          />
          <div
            className={`message-hold-spotlight ${closing ? "is-closing" : ""}`}
            style={{
              left: layout.spotlight.left,
              top: layout.spotlight.top,
              width: layout.spotlight.width,
              height: layout.spotlight.height,
            }}
            aria-hidden="true"
          />
          <div
            className={`message-hold-reactions ${closing ? "is-closing" : ""}`}
            style={{ left: layout.reaction.left, top: layout.reaction.top }}
            aria-label="Quick reactions"
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="message-hold-reaction"
                aria-label={`React with ${emoji}`}
                onClick={() => {
                  dismiss();
                  onReact(emoji);
                }}
              >
                {emoji}
              </button>
            ))}
            <button
              type="button"
              className="message-hold-reaction message-hold-more"
              aria-label="More reactions"
              onClick={() => {
                dismiss();
                reactAction?.onSelect();
              }}
            >
              <Plus size={20} />
            </button>
          </div>
          <div
            className={`message-hold-actions ${closing ? "is-closing" : ""}`}
            style={{ left: layout.actions.left, top: layout.actions.top }}
            role="menu"
            aria-label="Message actions"
          >
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                className={`message-hold-action ${action.danger ? "is-danger" : ""}`}
                onClick={() => {
                  dismiss();
                  action.onSelect();
                }}
              >
                <span aria-hidden="true">{action.icon}</span>
                {action.label}
              </button>
            ))}
          </div>
        </>,
        document.body
      )}
    </div>
  );
}
