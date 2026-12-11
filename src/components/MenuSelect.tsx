import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { haptic } from "../lib/haptics";

export type MenuSelectOption = {
  value: string;
  label: string;
  /** A second, quieter line under the label. */
  description?: string;
  /** A small drawn icon shown before the label. */
  icon?: ReactNode;
  /** A colour dot shown before the label (for roles, tags and so on). */
  swatch?: string;
  danger?: boolean;
  disabled?: boolean;
};

type MenuSelectProps = {
  label: string;
  value: string;
  options: MenuSelectOption[];
  onChange: (value: string) => void;
  /** Shown on the trigger when nothing matches the current value. */
  placeholder?: string;
  /** "field" fills its row (forms). "pill" hugs its text (toolbars and rows with other controls). */
  variant?: "field" | "pill";
  /** Adds a search box. On by default for lists longer than 8. */
  searchable?: boolean;
};

type Placement = { left: number; width: number; top?: number; bottom?: number; maxHeight: number; origin: string };

const CLOSE_MS = 180;
const GAP = 8;
const EDGE = 10;

/** True on phones and touch screens, where a bottom sheet is easier to use than a small pop-over. */
function wantsSheet(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(max-width: 640px)").matches || window.matchMedia("(pointer: coarse)").matches;
}

/**
 * A custom picker that replaces the browser's own select menu everywhere in MIZAKI.
 *
 * - Desktop: a glass pop-over that springs open from the button, with a highlight that glides
 *   between options. It flips upward when there is no room below.
 * - Phone or touch: a bottom sheet with large rows, closed by tapping outside or pulling down.
 * - Long lists get a search box. Typing letters jumps to a matching option.
 * - Arrow keys, Home, End, Enter, Space and Escape all work.
 */
export function MenuSelect({ label, value, options, onChange, placeholder = "Choose…", variant = "field", searchable }: MenuSelectProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [asSheet, setAsSheet] = useState(false);
  const [place, setPlace] = useState<Placement | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [glow, setGlow] = useState<{ top: number; height: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<number | null>(null);
  const typeahead = useRef({ text: "", at: 0 });
  const drag = useRef<{ startY: number } | null>(null);
  const id = useId();

  const selected = options.find((option) => option.value === value);
  const showSearch = searchable ?? options.length > 8;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => `${option.label} ${option.description ?? ""}`.toLowerCase().includes(needle));
  }, [options, query]);

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 232), viewportW - EDGE * 2);
    let left = rect.left;
    if (left + width > viewportW - EDGE) left = rect.right - width;
    left = Math.max(EDGE, Math.min(left, viewportW - width - EDGE));

    const below = viewportH - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const goUp = below < 230 && above > below;
    const originX = Math.max(0, Math.min(width, rect.left + rect.width / 2 - left));

    setPlace(goUp
      ? { left, width, bottom: viewportH - rect.top + GAP, maxHeight: Math.min(380, above), origin: `${originX}px bottom` }
      : { left, width, top: rect.bottom + GAP, maxHeight: Math.min(380, below), origin: `${originX}px top` });
  }, []);

  const finishClose = useCallback((restoreFocus: boolean) => {
    setClosing(true);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setQuery("");
      closeTimer.current = null;
      if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    }, CLOSE_MS);
  }, []);

  const close = useCallback((restoreFocus = true) => {
    if (!open || closing) return;
    finishClose(restoreFocus);
  }, [open, closing, finishClose]);

  function openMenu() {
    if (open) return;
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    setClosing(false);
    setQuery("");
    const sheet = wantsSheet();
    setAsSheet(sheet);
    if (!sheet) reposition();
    const index = options.findIndex((option) => option.value === value);
    setActive(Math.max(0, index));
    setOpen(true);
    haptic(6);
  }

  function choose(option: MenuSelectOption) {
    if (option.disabled) return;
    haptic(8);
    if (option.value !== value) onChange(option.value);
    close(true);
  }

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  // Focus the list (or the search box) once the panel exists.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      if (showSearch && !asSheet) searchRef.current?.focus({ preventScroll: true });
      else listRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, asSheet, showSearch]);

  // Stay attached to the button while the page scrolls or resizes; close on outside taps.
  useEffect(() => {
    if (!open) return;
    const onResize = () => { if (!asSheet) reposition(); };
    const onScroll = (event: Event) => {
      if (asSheet) return;
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      reposition();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, asSheet, reposition, close]);

  // Keep the highlight under the active option and keep that option in view.
  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!list || !item) { setGlow(null); return; }
    setGlow({ top: item.offsetTop, height: item.offsetHeight });
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 6;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 6;
  }, [open, active, visible, asSheet]);

  function move(to: number) {
    if (visible.length === 0) return;
    let next = (to + visible.length) % visible.length;
    // Skip disabled rows.
    for (let tries = 0; tries < visible.length && visible[next]?.disabled; tries += 1) {
      next = (next + (to >= active ? 1 : -1) + visible.length) % visible.length;
    }
    setActive(next);
  }

  function onPanelKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); move(active + 1); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); move(active - 1); return; }
    if (event.key === "Home") { event.preventDefault(); move(0); return; }
    if (event.key === "End") { event.preventDefault(); move(visible.length - 1); return; }
    if (event.key === "Enter" || (event.key === " " && event.target !== searchRef.current)) {
      event.preventDefault();
      const option = visible[active];
      if (option) choose(option);
      return;
    }
    // Jump to an option by typing its first letters (when there is no search box).
    if (!showSearch && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const now = Date.now();
      const state = typeahead.current;
      state.text = now - state.at > 700 ? event.key.toLowerCase() : state.text + event.key.toLowerCase();
      state.at = now;
      const hit = visible.findIndex((option) => option.label.toLowerCase().startsWith(state.text));
      if (hit >= 0) setActive(hit);
    }
  }

  // Pulling the sheet handle down closes it.
  function onHandleDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startY: event.clientY };
  }
  function onHandleMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const panel = panelRef.current;
    if (!state || !panel) return;
    const dy = Math.max(0, event.clientY - state.startY);
    panel.style.transition = "none";
    panel.style.transform = `translateY(${dy}px)`;
  }
  function onHandleUp(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    const panel = panelRef.current;
    drag.current = null;
    if (!state || !panel) return;
    const dy = Math.max(0, event.clientY - state.startY);
    panel.style.transition = "";
    panel.style.transform = "";
    if (dy > 70) close(true);
  }

  const optionId = (index: number) => `${id}-opt-${index}`;

  const panelStyle: CSSProperties | undefined = !asSheet && place
    ? { left: place.left, width: place.width, top: place.top, bottom: place.bottom, maxHeight: place.maxHeight, transformOrigin: place.origin }
    : undefined;

  const list = (
    <div
      ref={listRef}
      className="pick-list"
      role="listbox"
      tabIndex={-1}
      aria-label={label}
      aria-activedescendant={visible.length ? optionId(active) : undefined}
    >
      {glow && visible.length > 0 && (
        <span className="pick-glow" aria-hidden="true" style={{ transform: `translateY(${glow.top}px)`, height: glow.height }} />
      )}
      {visible.length === 0 && <div className="pick-empty">Nothing matches "{query.trim()}"</div>}
      {visible.map((option, index) => (
        <button
          type="button"
          key={option.value}
          id={optionId(index)}
          data-index={index}
          role="option"
          tabIndex={-1}
          aria-selected={option.value === value}
          disabled={option.disabled}
          className={`pick-option ${option.value === value ? "is-selected" : ""} ${option.danger ? "is-danger" : ""} ${index === active ? "is-active" : ""}`}
          onPointerMove={() => { if (active !== index && !option.disabled) setActive(index); }}
          onClick={() => choose(option)}
        >
          {option.swatch && <i className="pick-swatch" style={{ background: option.swatch }} aria-hidden="true" />}
          {option.icon && <span className="pick-icon" aria-hidden="true">{option.icon}</span>}
          <span className="pick-text">
            <span className="pick-label">{option.label}</span>
            {option.description && <span className="pick-desc">{option.description}</span>}
          </span>
          <Check className="pick-check" size={17} strokeWidth={2.6} aria-hidden="true" />
        </button>
      ))}
    </div>
  );

  const search = showSearch && (
    <label className="pick-search">
      <Search size={15} aria-hidden="true" />
      <input
        ref={searchRef}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setActive(0); }}
        placeholder="Search"
        aria-label={`Search ${label}`}
        autoComplete="off"
        enterKeyHint="search"
        spellCheck={false}
      />
    </label>
  );

  return (
    <div className={`menu-select is-${variant}`}>
      <button
        type="button"
        ref={triggerRef}
        className={`menu-select-trigger ${open && !closing ? "is-open" : ""}`}
        aria-label={`${label}: ${selected?.label ?? placeholder}`}
        aria-haspopup="listbox"
        aria-expanded={open && !closing}
        onClick={() => (open ? close(true) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!open) openMenu();
          }
        }}
      >
        {selected?.swatch && <i className="pick-swatch" style={{ background: selected.swatch }} aria-hidden="true" />}
        {selected?.icon && <span className="pick-icon" aria-hidden="true">{selected.icon}</span>}
        <span className="menu-select-value">{selected?.label ?? placeholder}</span>
        <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" />
      </button>

      {open && createPortal(
        <div className={`pick-layer ${asSheet ? "is-sheet" : "is-popover"} ${closing ? "is-closing" : ""}`}>
          {asSheet && <div className="pick-scrim" onPointerDown={() => close(false)} aria-hidden="true" />}
          <div
            ref={panelRef}
            className="pick-panel"
            style={panelStyle}
            role="dialog"
            aria-label={label}
            onKeyDown={onPanelKey}
          >
            {asSheet && (
              <div className="pick-grab" onPointerDown={onHandleDown} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp}>
                <span />
              </div>
            )}
            {asSheet && <div className="pick-title">{label}</div>}
            {search}
            {list}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
