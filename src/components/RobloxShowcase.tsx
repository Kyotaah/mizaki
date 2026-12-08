import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, ExternalLink, Folder, Gamepad2, Search } from "lucide-react";
import { Glyph } from "./Glyph";
import { Sheet } from "./Sheet";
import { haptic } from "../lib/haptics";
import { formatDay, type BadgeScanProgress, type GameBadge, type LastGame, type Showcase } from "../lib/showcase";

/* ==========================================================================
   Marks drawn for MIZAKI
   ========================================================================== */

/** The Verified seal: two rounded squares turned against each other, with a tick. */
export function VerifiedMark({ size = 24 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}v`} x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#58b6ff" />
          <stop offset="1" stopColor="#1670f0" />
        </linearGradient>
      </defs>
      <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="4" fill={`url(#${id}v)`} />
      <rect x="4.6" y="4.6" width="14.8" height="14.8" rx="4" fill={`url(#${id}v)`} transform="rotate(45 12 12)" />
      <path d="M8.4 12.3l2.5 2.5 4.7-5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ==========================================================================
   Shared pieces
   ========================================================================== */

function Art({ src, size = "md", children }: { src: string | null; size?: "sm" | "md" | "lg" | "xl"; children?: ReactNode }) {
  return (
    <span className={`badge-art ${size}`}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : children}
    </span>
  );
}

function ShelfNote({ title, text }: { title: string; text?: string }) {
  return (
    <div className="shelf-note">
      <b>{title}</b>
      {text && <span>{text}</span>}
    </div>
  );
}

type RowProps = {
  showcase: Showcase | null;
  /** The first read, or a refresh with nothing to show yet. */
  waiting: boolean;
};

/* ==========================================================================
   Row one: Roblox's own badges
   ========================================================================== */

export function RobloxBadgesRow({ waiting }: RowProps) {
  return (
    <section aria-label="Roblox badges">
      <div className="shelf-head">
        <h2 className="group-title">Roblox Badges</h2>
        <span className="showcase-unavailable">Temporary unavailable.</span>
      </div>
      <div className="group shelf">
        {waiting ? (
          <div className="shelf-skeleton" aria-busy="true" aria-label="Loading Roblox badges">
            <i className="skeleton" /><i className="skeleton" /><i className="skeleton" />
          </div>
        ) : (
          <ShelfNote
            title="Temporary unavailable"
            text="Roblox's official profile badges are temporarily unavailable in MIZAKI. Game badges are separate and remain available below."
          />
        )}
      </div>
    </section>
  );
}

/* ==========================================================================
   Row two: game badge folders
   ========================================================================== */

const SHELF_COUNT = 4;

type GameFolder = {
  key: string;
  name: string;
  universeId: number | null;
  placeId: number | null;
  iconUrl: string | null;
  badges: GameBadge[];
};

type SheetView =
  | { kind: "folders" }
  | { kind: "folder"; folderKey: string }
  | { kind: "badge"; badge: GameBadge; folderKey: string };

function winRateLabel(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0 || value > 100) {
    return "Roblox past-day earn rate unavailable";
  }
  const formatted = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 }).format(value);
  return formatted + "% past-day earn rate";
}

function WinRate({ value }: { value: number | null }) {
  return <span className="badge-rate-chip">{winRateLabel(value)}</span>;
}

type MenuOption = { value: string; label: string };

function GalleryMenu({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: string;
  options: MenuOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) {
      setMenuStyle(null);
      return;
    }

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const rect = trigger.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const viewportPadding = 8;
      const gap = 7;
      const availableBelow = window.innerHeight - rect.bottom - viewportPadding;
      const availableAbove = rect.top - viewportPadding;
      const menuHeight = Math.min(menuRect.height, window.innerHeight - viewportPadding * 2);
      const placeAbove = availableBelow < menuHeight && availableAbove > availableBelow;
      const top = placeAbove
        ? Math.max(viewportPadding, rect.top - menuHeight - gap)
        : Math.min(window.innerHeight - menuHeight - viewportPadding, rect.bottom + gap);
      const width = Math.min(menuRect.width || 270, window.innerWidth - viewportPadding * 2);
      const left = Math.max(viewportPadding, Math.min(window.innerWidth - width - viewportPadding, rect.right - width));

      setMenuStyle({
        position: "fixed",
        top,
        left,
        width,
        maxHeight: window.innerHeight - viewportPadding * 2,
        overflowY: "auto",
      });
    };

    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!controlRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    // Capture Escape before the enclosing Sheet handles it, so only the menu closes.
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const menu = open ? (
    <div
      ref={menuRef}
      className="badge-sort-menu"
      role="listbox"
      aria-label={ariaLabel}
      style={menuStyle ?? { visibility: "hidden" }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="option"
          aria-selected={value === option.value}
          className={"badge-sort-option" + (value === option.value ? " is-selected" : "")}
          onClick={() => {
            onChange(option.value);
            setOpen(false);
            triggerRef.current?.focus();
            haptic(5);
          }}
        >
          <span>{option.label}</span>
          {value === option.value && <span className="badge-sort-check" aria-hidden="true">✓</span>}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <div className="badge-sort-control" ref={controlRef}>
      <button
        ref={triggerRef}
        type="button"
        className="badge-sort-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selected?.label ?? "Choose"}</span>
        <ChevronDown size={15} className={open ? "is-open" : ""} />
      </button>
      {menu && createPortal(menu, document.body)}
    </div>
  );
}

function subtitle(badge: GameBadge): string {
  return [badge.gameName ? "in " + badge.gameName : "", formatDay(badge.awardedAt)].filter(Boolean).join(" · ");
}

function groupGameBadges(badges: GameBadge[]): GameFolder[] {
  const groups = new Map<string, GameFolder>();
  for (const badge of badges) {
    const name = badge.gameName?.trim() || "Unknown game";
    const key = badge.universeId ? "universe:" + badge.universeId : "name:" + name.toLocaleLowerCase();
    let folder = groups.get(key);
    if (!folder) {
      folder = {
        key,
        name,
        universeId: badge.universeId,
        placeId: badge.placeId,
        iconUrl: badge.gameIconUrl,
        badges: [],
      };
      groups.set(key, folder);
    }
    folder.iconUrl = folder.iconUrl ?? badge.gameIconUrl;
    folder.placeId = folder.placeId ?? badge.placeId;
    folder.badges.push(badge);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

type GameBadgesRowProps = RowProps & {
  badges?: GameBadge[];
  badgeScan?: BadgeScanProgress | null;
  scanningBadges?: boolean;
  canScanBadges?: boolean;
  badgeScanError?: string | null;
  onScanBadges?: () => void;
};

export function GameBadgesRow({
  showcase,
  waiting,
  badges = [],
  badgeScan = null,
  scanningBadges = false,
  canScanBadges = false,
  badgeScanError = null,
  onScanBadges,
}: GameBadgesRowProps) {
  const [view, setView] = useState<SheetView | null>(null);
  const [gameQuery, setGameQuery] = useState("");
  const [badgeQuery, setBadgeQuery] = useState("");
  const [gameSort, setGameSort] = useState("name");
  const [badgeSort, setBadgeSort] = useState("recent");
  const [rateFilter, setRateFilter] = useState("all");
  const games = showcase?.games ?? null;
  const recent = badges.length > 0 ? badges : games?.recent ?? [];
  const folders = groupGameBadges(recent);
  const totalRead = badgeScan?.scannedCount ?? games?.total ?? recent.length;
  const countComplete = badgeScan?.complete || (!badgeScan && games?.complete);
  // Keep the public shelf counter compact while retaining the full count in scan state.
  const count = totalRead > 99 ? "99+" : totalRead.toLocaleString() + (countComplete ? "" : "+");
  const selectedFolder = view?.kind === "folder" ? folders.find((folder) => folder.key === view.folderKey) ?? null : null;
  const normalizedGameQuery = gameQuery.trim().toLocaleLowerCase();
  const normalizedBadgeQuery = badgeQuery.trim().toLocaleLowerCase();
  const matchesBadgeQuery = (badge: GameBadge) =>
    (badge.name ?? "Game badge").toLocaleLowerCase().includes(normalizedBadgeQuery);
  const rateMatches = (badge: GameBadge) => {
    const rate = badge.winRatePercentage;
    if (rateFilter === "unavailable") return rate === null || !Number.isFinite(rate);
    if (rate === null || !Number.isFinite(rate) || rate < 0 || rate > 100) return false;
    if (rateFilter === "under1") return rate < 1;
    if (rateFilter === "1to5") return rate >= 1 && rate < 5;
    if (rateFilter === "5to10") return rate >= 5 && rate < 10;
    if (rateFilter === "10plus") return rate >= 10;
    return true;
  };
  const filteredFolders = folders
    .filter((folder) =>
      folder.name.toLocaleLowerCase().includes(normalizedGameQuery) &&
      (normalizedBadgeQuery.length === 0 || folder.badges.some(matchesBadgeQuery))
    )
    .sort((a, b) => {
      if (gameSort === "most") return b.badges.length - a.badges.length || a.name.localeCompare(b.name);
      if (gameSort === "fewest") return a.badges.length - b.badges.length || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  const matchingBadgeCount = (folder: GameFolder) =>
    normalizedBadgeQuery ? folder.badges.filter(matchesBadgeQuery).length : folder.badges.length;
  const filteredBadges = (selectedFolder?.badges ?? [])
    .filter((badge) => matchesBadgeQuery(badge) && rateMatches(badge))
    .sort((a, b) => {
      const leftRate = a.winRatePercentage;
      const rightRate = b.winRatePercentage;
      if (badgeSort === "lowest" || badgeSort === "highest") {
        if (leftRate === null && rightRate !== null) return 1;
        if (leftRate !== null && rightRate === null) return -1;
        if (leftRate !== null && rightRate !== null && leftRate !== rightRate) {
          return badgeSort === "lowest" ? leftRate - rightRate : rightRate - leftRate;
        }
      }
      const leftDate = a.awardedAt ? Date.parse(a.awardedAt) : 0;
      const rightDate = b.awardedAt ? Date.parse(b.awardedAt) : 0;
      if (leftDate !== rightDate) return badgeSort === "oldest" ? leftDate - rightDate : rightDate - leftDate;
      return (a.name ?? "").localeCompare(b.name ?? "");
    });

  const open = (next: SheetView) => {
    haptic(8);
    setView(next);
  };

  const openFolder = (folder: GameFolder, keepBadgeSearch = false) => {
    if (!keepBadgeSearch) setBadgeQuery("");
    setBadgeSort("recent");
    setRateFilter("all");
    open({ kind: "folder", folderKey: folder.key });
  };

  return (
    <section aria-label="Game badges">
      <div className="shelf-head">
        <h2 className="group-title">
          Game badge gallery {totalRead > 0 && <span className="shelf-count">{count}</span>}
        </h2>
        <div className="shelf-actions">
          {folders.length > 0 && (
            <button type="button" className="shelf-more" onClick={() => open({ kind: "folders" })}>
              All games
            </button>
          )}
        </div>
      </div>

      <div className="group shelf">
        {waiting ? (
          <div className="shelf-skeleton" aria-busy="true" aria-label="Loading game badges">
            <i className="skeleton" /><i className="skeleton" /><i className="skeleton" /><i className="skeleton" />
          </div>
        ) : !showcase && recent.length === 0 ? (
          <ShelfNote title="Not loaded yet" text="Game badges load when a signed-in member opens this profile." />
        ) : !games && recent.length === 0 ? (
          <ShelfNote
            title="Couldn't read game badges"
            text="Roblox doesn't share them when a player keeps their inventory private, or it didn't answer."
          />
        ) : folders.length === 0 ? (
          <ShelfNote
            title={badgeScan && !badgeScan.complete ? "Building the badge gallery…" : (games?.total ?? totalRead) === 0 ? "No game badges yet" : count + " game badges earned"}
            text={badgeScan && !badgeScan.complete ? "MIZAKI is reading the Roblox inventory in safe batches. Your progress is saved automatically." : (games?.total ?? totalRead) === 0 ? "Badges earned in Roblox games will show up here." : "Their details aren't available right now."}
          />
        ) : (
          <div className="game-folder-grid game-folder-grid-preview">
            {folders.slice(0, SHELF_COUNT).map((folder) => (
              <button key={folder.key} type="button" className="game-folder-card" onClick={() => openFolder(folder)}>
                <Art src={folder.iconUrl} size="lg">
                  <Folder size={24} />
                </Art>
                <span className="game-folder-copy">
                  <strong>{folder.name}</strong>
                  <small>{folder.badges.length} {folder.badges.length === 1 ? "badge" : "badges"}</small>
                </span>
                <ChevronRight size={16} className="row-chevron" />
              </button>
            ))}
          </div>
        )}
      </div>
      {badgeScan && (
        <div className="badge-scan-status" aria-live="polite">
          <span>
            {badgeScan.complete
              ? "Complete collection indexed · " + recent.length.toLocaleString() + " badges"
              : "Indexed " + badgeScan.scannedCount.toLocaleString() + " badges so far" + (badgeScan.inventoryComplete ? " · loading badge details" : " · reading inventory")}
          </span>
          {badgeScanError && <span role="alert">{badgeScanError}</span>}
          {canScanBadges && !badgeScan.complete && onScanBadges && (
            <button type="button" className="btn btn-tinted btn-sm" onClick={onScanBadges} disabled={scanningBadges}>
              {scanningBadges ? "Scanning…" : "Continue scanning"}
            </button>
          )}
        </div>
      )}
      {canScanBadges && badgeScanError && !badgeScan && onScanBadges && (
        <div className="badge-scan-status" role="alert">
          <span>{badgeScanError}</span>
          <button type="button" className="btn btn-tinted btn-sm" onClick={onScanBadges} disabled={scanningBadges}>Retry scan</button>
        </div>
      )}

      {view?.kind === "folders" && (
        <Sheet title="Game badge gallery" onClose={() => setView(null)}>
          <div className="badge-gallery-searches">
            <label className="badge-library-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={gameQuery}
                onChange={(event) => setGameQuery(event.target.value)}
                placeholder="Search games by name"
                aria-label="Search games by name"
              />
            </label>
            <label className="badge-library-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={badgeQuery}
                onChange={(event) => setBadgeQuery(event.target.value)}
                placeholder="Search badge names across games"
                aria-label="Search badge names across games"
              />
            </label>
          </div>
          <div className="badge-gallery-toolbar">
            <span className="badge-gallery-result-count">
              {filteredFolders.length.toLocaleString()} {filteredFolders.length === 1 ? "game" : "games"}
              {normalizedBadgeQuery ? " · matching badges" : ""}
            </span>
            <div className="badge-gallery-menu-row">
              <span>Sort games</span>
              <GalleryMenu
                value={gameSort}
                onChange={setGameSort}
                ariaLabel="Sort games"
                options={[
                  { value: "name", label: "Name · A to Z" },
                  { value: "most", label: "Most badges" },
                  { value: "fewest", label: "Fewest badges" },
                ]}
              />
            </div>
          </div>
          {filteredFolders.length > 0 ? (
            <div className="game-folder-grid">
              {filteredFolders.map((folder) => (
                <button key={folder.key} type="button" className="game-folder-card" onClick={() => openFolder(folder, true)}>
                  <Art src={folder.iconUrl} size="lg">
                    <Folder size={24} />
                  </Art>
                  <span className="game-folder-copy">
                    <strong>{folder.name}</strong>
                    <small>
                      {matchingBadgeCount(folder).toLocaleString()} {matchingBadgeCount(folder) === 1 ? "badge" : "badges"}
                      {normalizedBadgeQuery ? " found" : ""}
                    </small>
                  </span>
                  <ChevronRight size={16} className="row-chevron" />
                </button>
              ))}
            </div>
          ) : (
            <ShelfNote title="No games found" text="Try another game name." />
          )}
          <p className="group-footer">
            {badgeScan?.complete
              ? "This is the complete badge collection returned by Roblox. A badge whose details Roblox doesn't provide is kept under Unknown game."
              : "This gallery updates in batches as Roblox returns more badge inventory and details."}
          </p>
        </Sheet>
      )}

      {view?.kind === "folder" && selectedFolder && (
        <Sheet title={selectedFolder.name} onClose={() => setView(null)} onBack={() => setView({ kind: "folders" })}>
          <div className="game-folder-summary">
            <Art src={selectedFolder.iconUrl} size="lg"><Gamepad2 size={24} /></Art>
            <span>{selectedFolder.badges.length.toLocaleString()} {selectedFolder.badges.length === 1 ? "badge" : "badges"}</span>
          </div>
          <label className="badge-library-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={badgeQuery}
              onChange={(event) => setBadgeQuery(event.target.value)}
              placeholder="Search badges in this game"
              aria-label="Search badges in this game"
            />
          </label>
          <div className="badge-gallery-filter-grid">
            <div className="badge-gallery-menu-row">
              <span>Sort badges</span>
              <GalleryMenu
                value={badgeSort}
                onChange={setBadgeSort}
                ariaLabel="Sort badges"
                options={[
                  { value: "recent", label: "Newest earned" },
                  { value: "oldest", label: "Oldest earned" },
                  { value: "lowest", label: "Lowest past-day earn rate" },
                  { value: "highest", label: "Highest past-day earn rate" },
                ]}
              />
            </div>
            <div className="badge-gallery-menu-row">
              <span>Rarity filter</span>
              <GalleryMenu
                value={rateFilter}
                onChange={setRateFilter}
                ariaLabel="Filter badges by Roblox past-day earn rate"
                options={[
                  { value: "all", label: "All badges" },
                  { value: "under1", label: "Under 1% past-day" },
                  { value: "1to5", label: "1% to under 5%" },
                  { value: "5to10", label: "5% to under 10%" },
                  { value: "10plus", label: "10% or higher" },
                  { value: "unavailable", label: "Rate unavailable" },
                ]}
              />
            </div>
          </div>
          {filteredBadges.length > 0 ? (
            <div className="group">
              {filteredBadges.map((badge) => (
                <button key={badge.id} type="button" className="row has-tile badge-row" onClick={() => open({ kind: "badge", badge, folderKey: selectedFolder.key })}>
                  <Art src={badge.iconUrl} size="sm"><Glyph name="medal" size={22} /></Art>
                  <span className="badge-row-content">
                    <span className="row-title">{badge.name ?? "Game badge"}</span>
                    <span className="badge-row-meta">
                      <span className="row-sub">{formatDay(badge.awardedAt) || "Earned date unavailable"}</span>
                      <WinRate value={badge.winRatePercentage} />
                    </span>
                  </span>
                  <ChevronRight size={16} className="row-chevron" />
                </button>
              ))}
            </div>
          ) : (
            <ShelfNote title="No badges found" text="Try another badge name or change the sort order." />
          )}
          <p className="group-footer">Roblox provides a past-day earn-rate percentage, not official named rarity tiers. The rate filters are percentage ranges and do not represent lifetime rarity.</p>
        </Sheet>
      )}

      {view?.kind === "badge" && (
        <Sheet title={view.badge.name ?? "Game badge"} onClose={() => setView(null)} onBack={() => setView({ kind: "folder", folderKey: view.folderKey })}>
          <div className="badge-detail">
            <Art src={view.badge.iconUrl} size="xl"><Glyph name="medal" size={52} /></Art>
            <h3>{view.badge.name ?? "Game badge"}</h3>
            {subtitle(view.badge) && <span className="badge-when">{subtitle(view.badge)}</span>}
            {view.badge.description && <p>{view.badge.description}</p>}
            <div className="badge-rarity-card">
              <WinRate value={view.badge.winRatePercentage} />
              <span className="badge-rarity-rate">Roblox's past-day earn-rate statistic, not lifetime rarity. A 0% value means no measurable awards in that period.</span>
            </div>
            <div className="badge-actions">
              <a className="btn btn-tinted" href={"https://www.roblox.com/badges/" + view.badge.id} target="_blank" rel="noreferrer">
                View badge <ExternalLink size={15} />
              </a>
              {view.badge.placeId && (
                <a className="btn btn-gray" href={"https://www.roblox.com/games/" + view.badge.placeId} target="_blank" rel="noreferrer">
                  View game <ExternalLink size={15} />
                </a>
              )}
            </div>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ==========================================================================
   Last played
   ========================================================================== */

/** The game of the most recent badge. Roblox does not say what someone played last, so the card says where this comes from. */
export function LastGameCard({ lastGame }: { lastGame: LastGame | null }) {
  if (!lastGame) return null;

  const href = lastGame.placeId ? `https://www.roblox.com/games/${lastGame.placeId}` : null;

  return (
    <section aria-label="Last played game">
      <h2 className="group-title">Last played</h2>
      <div className="group">
        <div className="row last-game">
          <Art src={lastGame.iconUrl} size="lg">
            <Glyph name="controller" size={28} />
          </Art>
          <span className="row-body">
            <span className="row-title">{lastGame.name ?? "A Roblox experience"}</span>
            <span className="row-sub">
              {lastGame.badgeName ? `Earned ${lastGame.badgeName}` : "Earned a badge"} · {formatDay(lastGame.awardedAt)}
            </span>
          </span>
          {href && (
            <a className="btn btn-tinted btn-sm" href={href} target="_blank" rel="noreferrer" aria-label={`View ${lastGame.name ?? "the game"} on Roblox`}>
              View
            </a>
          )}
        </div>
      </div>
      <p className="group-footer">Roblox doesn't share the last game someone played, so this is the game of their most recent badge.</p>
    </section>
  );
}
