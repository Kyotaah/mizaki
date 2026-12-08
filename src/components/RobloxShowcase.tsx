import { useId, useState, type ReactNode } from "react";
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
  const [badgeSort, setBadgeSort] = useState("recent");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const games = showcase?.games ?? null;
  const recent = badges.length > 0 ? badges : games?.recent ?? [];
  const folders = groupGameBadges(recent);
  const totalRead = badgeScan?.scannedCount ?? games?.total ?? recent.length;
  const count = totalRead.toLocaleString() + (badgeScan?.complete || (!badgeScan && games?.complete) ? "" : "+");
  const selectedFolder = view?.kind === "folder" ? folders.find((folder) => folder.key === view.folderKey) ?? null : null;
  const filteredFolders = folders.filter((folder) => folder.name.toLocaleLowerCase().includes(gameQuery.trim().toLocaleLowerCase()));
  const filteredBadges = (selectedFolder?.badges ?? [])
    .filter((badge) => (badge.name ?? "Game badge").toLocaleLowerCase().includes(badgeQuery.trim().toLocaleLowerCase()))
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
      return rightDate - leftDate;
    });

  const open = (next: SheetView) => {
    haptic(8);
    setView(next);
  };

  const openFolder = (folder: GameFolder) => {
    setBadgeQuery("");
    setBadgeSort("recent");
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
          {filteredFolders.length > 0 ? (
            <div className="game-folder-grid">
              {filteredFolders.map((folder) => (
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
        <Sheet title={selectedFolder.name} onClose={() => setView(null)}>
          <div className="game-folder-summary">
            <Art src={selectedFolder.iconUrl} size="lg"><Gamepad2 size={24} /></Art>
            <span>{selectedFolder.badges.length} badges</span>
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
          <div className="badge-library-filter-label">
            <span>Sort by</span>
            <div
              className="badge-sort-control"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSortMenuOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSortMenuOpen(false);
              }}
            >
              <button
                type="button"
                className="badge-sort-trigger"
                aria-haspopup="listbox"
                aria-expanded={sortMenuOpen}
                onClick={() => setSortMenuOpen((open) => !open)}
              >
                <span>{badgeSort === "lowest" ? "Lowest past-day earn rate" : badgeSort === "highest" ? "Highest past-day earn rate" : "Recently earned"}</span>
                <ChevronDown size={15} className={sortMenuOpen ? "is-open" : ""} />
              </button>
              {sortMenuOpen && (
                <div className="badge-sort-menu" role="listbox" aria-label="Sort badges">
                  {[
                    { value: "recent", label: "Recently earned" },
                    { value: "lowest", label: "Lowest past-day earn rate" },
                    { value: "highest", label: "Highest past-day earn rate" },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={badgeSort === option.value}
                      className={"badge-sort-option" + (badgeSort === option.value ? " is-selected" : "")}
                      onClick={() => {
                        setBadgeSort(option.value);
                        setSortMenuOpen(false);
                        haptic(5);
                      }}
                    >
                      <span>{option.label}</span>
                      {badgeSort === option.value && <span className="badge-sort-check" aria-hidden="true">✓</span>}
                    </button>
                  ))}
                </div>
              )}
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
          <p className="group-footer">Roblox's response supplies a percentage rather than a named tier. Sort by the lowest rate to find the least commonly earned badges.</p>
        </Sheet>
      )}

      {view?.kind === "badge" && (
        <Sheet title={view.badge.name ?? "Game badge"} onClose={() => setView(null)}>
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
              <button type="button" className="btn btn-gray" onClick={() => setView({ kind: "folder", folderKey: view.folderKey })}>
                Back to game
              </button>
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
