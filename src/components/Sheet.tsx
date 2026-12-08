import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, X } from "lucide-react";

type SheetProps = {
  title: string;
  onClose: () => void;
  /** Return to the previous screen; defaults to closing back to the underlying page. */
  onBack?: () => void;
  children: ReactNode;
  /** Extra class on the sheet, for page-specific tweaks. */
  className?: string;
};

const CLOSE_MS = 260;

/**
 * A bottom sheet on phones (drag the handle down to dismiss) and a centred
 * modal on larger screens. Closes with Escape or a tap outside, and returns
 * focus to whatever opened it.
 */
export function Sheet({ title, onClose, onBack, children, className = "" }: SheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const drag = useRef<{ startY: number; lastY: number; lastT: number; velocity: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  // The parent often passes a fresh function on every render. Keeping it in a ref
  // means the effect below runs once, so focus is never pulled back into the sheet.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onBackRef = useRef(onBack ?? onClose);
  onBackRef.current = onBack ?? onClose;

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    window.setTimeout(() => onCloseRef.current(), CLOSE_MS);
  }, []);

  useEffect(() => {
    opener.current = document.activeElement;
    sheetRef.current?.focus({ preventScroll: true });
    document.documentElement.classList.add("has-sheet");

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("has-sheet");
      if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    };
  }, [requestClose]);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY, lastY: event.clientY, lastT: performance.now(), velocity: 0 };
    sheetRef.current?.classList.add("is-dragging");
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const sheet = sheetRef.current;
    if (!state || !sheet) return;
    const now = performance.now();
    const dy = Math.max(0, event.clientY - state.startY);
    state.velocity = (event.clientY - state.lastY) / Math.max(1, now - state.lastT);
    state.lastY = event.clientY;
    state.lastT = now;
    // Rubber-band slightly so the sheet feels attached to the finger.
    sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const sheet = sheetRef.current;
    drag.current = null;
    if (!state || !sheet) return;
    sheet.classList.remove("is-dragging");
    const dy = Math.max(0, event.clientY - state.startY);
    if (dy > 110 || state.velocity > 0.6) {
      sheet.style.transform = "";
      requestClose();
    } else {
      sheet.style.transition = "transform 420ms var(--spring-gentle)";
      sheet.style.transform = "";
      window.setTimeout(() => {
        if (sheetRef.current) sheetRef.current.style.transition = "";
      }, 440);
    }
  }

  return (
    <div
      className={`sheet-scrim ${closing ? "is-closing" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={sheetRef}
        className={`sheet ${closing ? "is-closing" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div
          className="sheet-grab"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-hidden="true"
        />
        <div className="sheet-head">
          <div className="sheet-head-main">
            <button type="button" className="sheet-back" onClick={() => onBackRef.current()} aria-label="Back">
              <ChevronLeft size={18} aria-hidden="true" />
              <span>Back</span>
            </button>
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={requestClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
