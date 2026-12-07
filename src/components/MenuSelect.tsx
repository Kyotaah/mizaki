import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type MenuSelectOption = { value: string; label: string };

type MenuSelectProps = {
  label: string;
  value: string;
  options: MenuSelectOption[];
  onChange: (value: string) => void;
};

/** Small branded listbox for role selection; avoids the browser's native select popup. */
export function MenuSelect({ label, value, options, onChange }: MenuSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
      if (!items?.length) return;
      event.preventDefault();
      const current = [...items].indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "ArrowDown"
        ? Math.min(items.length - 1, current + 1)
        : Math.max(0, current < 0 ? 0 : current - 1);
      items[next]?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function openMenu() {
    setOpen(true);
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>('[role="option"]')?.focus());
  }

  return (
    <div className="menu-select" ref={rootRef}>
      <button
        type="button"
        className="menu-select-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => open ? setOpen(false) : openMenu()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!open) openMenu();
          }
        }}
      >
        <span>{selected?.label ?? "Choose…"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div className="menu-select-popover" role="listbox" aria-label={label} ref={menuRef}>
          {options.map((option) => (
            <button
              type="button"
              role="option"
              aria-selected={option.value === value}
              className="menu-select-option"
              key={option.value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onChange(option.value);
                  setOpen(false);
                }
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
