import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { Glyph } from "./Glyph";
import { Sheet } from "./Sheet";
import { haptic } from "../lib/haptics";
import { formatDay, type GameBadge, type LastGame, type Showcase } from "../lib/showcase";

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

/** The Plus sign: a warm squircle with a plus and the MIZAKI glint. */
export function PlusMark({ size = 24 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}p`} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffe27a" />
          <stop offset="1" stopColor="#f08a14" />
        </linearGradient>
      </defs>
      <rect x="2.6" y="2.6" width="18.8" height="18.8" rx="6.2" fill={`url(#${id}p)`} />
      <path d="M12 7.4v9.2M7.4 12h9.2" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M18.6 3.2l.55 1.45 1.45.55-1.45.55-.55 1.45-.55-1.45-1.45-.55 1.45-.55z" fill="#fff" />
    </svg>
  );
}

/** A small "Plus" pill that sits next to a Roblox name. */
export function PlusPill() {
  return (
    <span className="plus-pill" title="Roblox Plus, set by the member">
      <PlusMark size={15} />
      Plus
    </span>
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

type OfficialTile = { key: string; name: string; description: string; imageUrl: string | null; verified?: boolean };

function officialTiles(showcase: Showcase): OfficialTile[] {
  const tiles: OfficialTile[] = [];
  if (showcase.verified) {
    tiles.push({
      key: "verified",
      name: "Verified",
      description: "Roblox has verified this account.",
      imageUrl: null,
      verified: true,
    });
  }
  for (const badge of showcase.official ?? []) {
    tiles.push({ key: `official-${badge.id}`, name: badge.name, description: badge.description, imageUrl: badge.imageUrl });
  }
  return tiles;
}

export function RobloxBadgesRow({ showcase, waiting }: RowProps) {
  const [open, setOpen] = useState<OfficialTile | null>(null);
  const tiles = showcase ? officialTiles(showcase) : [];

  return (
    <section aria-label="Roblox badges">
      <div className="shelf-head">
        <h2 className="group-title">Roblox badges</h2>
      </div>

      <div className="group shelf">
        {waiting ? (
          <div className="shelf-skeleton" aria-busy="true" aria-label="Loading Roblox badges">
            <i className="skeleton" /><i className="skeleton" /><i className="skeleton" />
          </div>
        ) : !showcase ? (
          <ShelfNote title="Not loaded yet" text="Roblox badges load when a signed-in member opens this profile." />
        ) : tiles.length === 0 ? (
          <ShelfNote
            title={showcase.official === null ? "Roblox didn't share badges right now" : "No Roblox badges"}
            text={showcase.official === null ? "They'll show up here after the next refresh." : "Roblox only hands out a few official badges these days."}
          />
        ) : (
          <ul className="shelf-list">
            {tiles.map((tile, index) => (
              <li key={tile.key} style={{ "--i": index } as CSSProperties}>
                <button
                  type="button"
                  className="badge-tile"
                  onClick={() => {
                    haptic(8);
                    setOpen(tile);
                  }}
                >
                  <Art src={tile.imageUrl}>
                    {tile.verified ? <VerifiedMark size={40} /> : <Glyph name="shield" size={32} />}
                  </Art>
                  <span className="badge-label">{tile.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <div className="badge-detail">
            <Art src={open.imageUrl} size="xl">
              {open.verified ? <VerifiedMark size={64} /> : <Glyph name="shield" size={52} />}
            </Art>
            <h3>{open.name}</h3>
            <p>{open.description || "An official Roblox badge."}</p>
          </div>
        </Sheet>
      )}
    </section>
  );
}

/* ==========================================================================
   Row two: game badges
   ========================================================================== */

const SHELF_COUNT = 10;

type SheetView = { kind: "list" } | { kind: "badge"; badge: GameBadge; fromList: boolean };

function subtitle(badge: GameBadge): string {
  return [badge.gameName ? `in ${badge.gameName}` : "", formatDay(badge.awardedAt)].filter(Boolean).join(" · ");
}

export function GameBadgesRow({ showcase, waiting }: RowProps) {
  const [view, setView] = useState<SheetView | null>(null);
  const games = showcase?.games ?? null;
  const recent = games?.recent ?? [];

  const count = games ? `${games.total.toLocaleString()}${games.complete ? "" : "+"}` : "";

  const open = (next: SheetView) => {
    haptic(8);
    setView(next);
  };

  return (
    <section aria-label="Game badges">
      <div className="shelf-head">
        <h2 className="group-title">
          Game badges {games && games.total > 0 && <span className="shelf-count">{count}</span>}
        </h2>
        {recent.length > 0 && (
          <button type="button" className="shelf-more" onClick={() => open({ kind: "list" })}>
            See all
          </button>
        )}
      </div>

      <div className="group shelf">
        {waiting ? (
          <div className="shelf-skeleton" aria-busy="true" aria-label="Loading game badges">
            <i className="skeleton" /><i className="skeleton" /><i className="skeleton" /><i className="skeleton" />
          </div>
        ) : !showcase ? (
          <ShelfNote title="Not loaded yet" text="Game badges load when a signed-in member opens this profile." />
        ) : !games ? (
          <ShelfNote
            title="Couldn't read game badges"
            text="Roblox doesn't share them when a player keeps their inventory private, or it didn't answer."
          />
        ) : recent.length === 0 ? (
          <ShelfNote
            title={games.total === 0 ? "No game badges yet" : `${count} game badges earned`}
            text={games.total === 0 ? "Badges earned in Roblox games will show up here." : "Their details aren't available right now."}
          />
        ) : (
          <ul className="shelf-list">
            {recent.slice(0, SHELF_COUNT).map((badge, index) => (
              <li key={badge.id} style={{ "--i": index } as CSSProperties}>
                <button type="button" className="badge-tile" onClick={() => open({ kind: "badge", badge, fromList: false })}>
                  <Art src={badge.iconUrl}>
                    <Glyph name="medal" size={30} />
                  </Art>
                  <span className="badge-label">{badge.name ?? "Game badge"}</span>
                </button>
              </li>
            ))}
            {recent.length > SHELF_COUNT && (
              <li>
                <button type="button" className="badge-tile badge-more" onClick={() => open({ kind: "list" })}>
                  <span className="badge-art md">
                    <ChevronRight size={22} />
                  </span>
                  <span className="badge-label">See all</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>

      {view?.kind === "list" && games && (
        <Sheet title="Game badges" onClose={() => setView(null)}>
          <div className="group">
            {recent.map((badge) => (
              <button key={badge.id} type="button" className="row has-tile badge-row" onClick={() => open({ kind: "badge", badge, fromList: true })}>
                <Art src={badge.iconUrl} size="sm">
                  <Glyph name="medal" size={22} />
                </Art>
                <span className="row-body">
                  <span className="row-title">{badge.name ?? "Game badge"}</span>
                  {subtitle(badge) && <span className="row-sub">{subtitle(badge)}</span>}
                </span>
                <ChevronRight size={16} className="row-chevron" />
              </button>
            ))}
          </div>
          <p className="group-footer">
            {games.complete
              ? `The ${recent.length} most recent of ${games.total.toLocaleString()}.`
              : "Roblox lists more badges than MIZAKI reads, so this is a selection."}
          </p>
        </Sheet>
      )}

      {view?.kind === "badge" && (
        <Sheet title={view.badge.name ?? "Game badge"} onClose={() => setView(null)}>
          <div className="badge-detail">
            <Art src={view.badge.iconUrl} size="xl">
              <Glyph name="medal" size={52} />
            </Art>
            <h3>{view.badge.name ?? "Game badge"}</h3>
            {subtitle(view.badge) && <span className="badge-when">{subtitle(view.badge)}</span>}
            {view.badge.description && <p>{view.badge.description}</p>}
            <div className="badge-actions">
              <a className="btn btn-tinted" href={`https://www.roblox.com/badges/${view.badge.id}`} target="_blank" rel="noreferrer">
                View badge <ExternalLink size={15} />
              </a>
              {view.badge.placeId && (
                <a className="btn btn-gray" href={`https://www.roblox.com/games/${view.badge.placeId}`} target="_blank" rel="noreferrer">
                  View game <ExternalLink size={15} />
                </a>
              )}
              {view.fromList && (
                <button type="button" className="btn btn-gray" onClick={() => setView({ kind: "list" })}>
                  All badges
                </button>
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
