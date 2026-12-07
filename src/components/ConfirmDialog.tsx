import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";

type ConfirmDialogProps = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger" | "accent";
  requiredText?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Branded confirmation sheet: bottom sheet on phones, frosted modal on desktop. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone = "danger",
  requiredText,
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState("");
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeTimer = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canConfirm = !busy && (!requiredText || typed === requiredText);
  const busyRef = useRef(busy);
  const onCancelRef = useRef(onCancel);
  busyRef.current = busy;
  onCancelRef.current = onCancel;

  function requestClose() {
    if (busyRef.current || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => onCancelRef.current(), 220);
  }

  function handleConfirm() {
    if (!canConfirm || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    onConfirm();
  }

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.documentElement.classList.add("has-confirm-dialog");
    const focusTarget = requiredText ? inputRef.current : dialogRef.current;
    focusTarget?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.documentElement.classList.remove("has-confirm-dialog");
      previousFocus?.focus({ preventScroll: true });
    };
  }, [requiredText]);

  return (
    <div
      className={`mizaki-dialog-scrim ${closing ? "is-closing" : ""}`}
      aria-hidden={closing}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={`mizaki-dialog mizaki-dialog-${tone} ${closing ? "is-closing" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mizaki-dialog-title"
        aria-describedby="mizaki-dialog-description"
        tabIndex={-1}
      >
        <div className="mizaki-dialog-heading">
          <span className="mizaki-dialog-symbol" aria-hidden="true">
            {tone === "danger" ? <AlertTriangle size={21} /> : <Info size={21} />}
          </span>
          <div className="mizaki-dialog-copy">
            <h2 id="mizaki-dialog-title">{title}</h2>
            <p id="mizaki-dialog-description">{description}</p>
          </div>
        </div>

        {requiredText && (
          <label className="mizaki-dialog-confirm-field">
            <span>Type <strong>{requiredText}</strong> to confirm</span>
            <input
              ref={inputRef}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={requiredText}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              disabled={busy || closing}
            />
          </label>
        )}

        <div className="mizaki-dialog-actions">
          <button type="button" className="mizaki-dialog-cancel" onClick={requestClose} disabled={busy || closing}>
            Cancel
          </button>
          <button
            type="button"
            className={`mizaki-dialog-confirm ${tone === "danger" ? "is-danger" : "is-accent"}`}
            onClick={handleConfirm}
            disabled={!canConfirm || closing}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
