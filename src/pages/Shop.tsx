import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, ChevronRight, Gamepad2, History, MessageCircle, Trophy } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { loadProfile } from "../lib/profile";
import { formatRozaki, useEconomy, type CatalogEntry, type LedgerEntry } from "../lib/rozaki";
import { haptic } from "../lib/haptics";
import { PageHeader } from "../components/PageHeader";
import { Sheet } from "../components/Sheet";
import { Avatar } from "../components/Avatar";
import { DECORATIONS, DecoratedAvatar, RozakiCoin, type DecorationInfo } from "../components/decorations";
import { ProfileEffectsShop } from "../components/profile-effects/ProfileEffectsShop";

type Filter = "all" | "static" | "animated";
type View = "shop" | "owned";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "static", label: "Still" },
  { id: "animated", label: "Animated" },
];

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** The reason a line is in the activity list, in plain words. */
function ledgerTitle(entry: LedgerEntry): string {
  if (entry.note) return entry.note;
  const names: Record<string, string> = {
    welcome: "Welcome gift",
    message: "Chat messages",
    achievement: "Achievement",
    daily: "Daily check-in",
    roblox: "Roblox verified",
    purchase: "Bought a decoration",
    grant: "Gift from MIZAKI",
  };
  return names[entry.kind] ?? "Rozaki";
}

export function Shop({ session }: { session: AppSession }) {
  const { api, status, wallet, refresh } = useEconomy();
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [equipped, setEquipped] = useState<string | null>(null);
  const [me, setMe] = useState<{ name: string; avatar: string | null }>({ name: session.user.email?.split("@")[0] || "You", avatar: null });
  const [view, setView] = useState<View>("shop");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [toast, setToast] = useState("");
  const [toastClosing, setToastClosing] = useState(false);
  const toastCloseTimer = useRef<number | null>(null);
  const [activity, setActivity] = useState<LedgerEntry[] | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);

  const say = useCallback((text: string) => {
    setToast(text);
  }, []);

  useEffect(() => {
    if (!toast) return;
    setToastClosing(false);
    const timer = window.setTimeout(() => {
      setToastClosing(true);
      toastCloseTimer.current = window.setTimeout(() => {
        setToast("");
        setToastClosing(false);
        toastCloseTimer.current = null;
      }, 180);
    }, 2600);
    return () => {
      window.clearTimeout(timer);
      if (toastCloseTimer.current !== null) {
        window.clearTimeout(toastCloseTimer.current);
        toastCloseTimer.current = null;
      }
    };
  }, [toast]);

  useEffect(() => () => {
    if (toastCloseTimer.current !== null) window.clearTimeout(toastCloseTimer.current);
  }, []);

  // Prices, what the member owns, and what they are wearing.
  useEffect(() => {
    if (status !== "ready") return;
    let current = true;

    Promise.all([api.catalog(), api.owned(), api.equipped()])
      .then(([catalog, ownedIds, wornId]) => {
        if (!current) return;
        setPrices(Object.fromEntries(catalog.map((entry: CatalogEntry) => [entry.id, entry.price])));
        setOwned(new Set(ownedIds));
        setEquipped(wornId);
      })
      .catch(() => undefined);

    return () => {
      current = false;
    };
  }, [api, status]);

  // The member's own photo and name, so every preview shows them wearing it.
  useEffect(() => {
    let current = true;
    loadProfile(session.user.id, session.user.email)
      .then((profile) => current && setMe({ name: profile.display_name, avatar: profile.avatar_url }))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [session.user.id, session.user.email]);

  const priceOf = useCallback((item: DecorationInfo) => prices[item.id] ?? item.price, [prices]);
  const balance = wallet?.balance ?? 0;

  const items = useMemo(() => {
    const byKind = DECORATIONS.filter((item) => filter === "all" || item.kind === filter);
    return view === "owned" ? byKind.filter((item) => owned.has(item.id)) : byKind;
  }, [filter, view, owned]);

  const open = DECORATIONS.find((item) => item.id === openId) ?? null;

  async function claim() {
    if (busy) return;
    setBusy("claim");
    setProblem("");
    try {
      const result = await api.claimDaily();
      haptic(14);
      say(`Checked in. +${result.amount} Rozaki, day ${result.streak}.`);
      await refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : "Could not check in.");
    } finally {
      setBusy(null);
    }
  }

  async function buy(item: DecorationInfo) {
    if (busy) return;
    setBusy(item.id);
    setProblem("");
    try {
      await api.buy(item.id);
      haptic(16);
      setOwned((current) => new Set(current).add(item.id));
      say(`${item.name} is yours.`);
      await refresh();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not buy that.");
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  async function wear(item: DecorationInfo | null) {
    if (busy) return;
    setBusy(item?.id ?? "off");
    setProblem("");
    try {
      await api.equip(item?.id ?? null);
      haptic(10);
      setEquipped(item?.id ?? null);
      say(item ? `Now wearing ${item.name}.` : "Decoration removed.");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not change your decoration.");
    } finally {
      setBusy(null);
    }
  }

  async function showActivity() {
    setActivityOpen(true);
    try {
      setActivity(await api.ledger(40));
    } catch {
      setActivity([]);
    }
  }

  if (status === "loading") {
    return (
      <div className="shop-page">
        <PageHeader title="Shop" />
        <div className="shop-skeleton" aria-busy="true" aria-label="Loading the shop">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
      </div>
    );
  }

  if (status === "unavailable" || !wallet) {
    return (
      <div className="shop-page">
        <PageHeader title="Shop" />
        <div className="empty">
          <span className="tile tile-yellow"><RozakiCoin size={26} /></span>
          <b>The shop is not open yet</b>
          <p>Rozaki needs one more database update before it can start. Check back soon.</p>
        </div>
      </div>
    );
  }

  const claimedToday = !wallet.can_claim;
  const lit = Math.min(wallet.streak, 7);

  return (
    <div className="shop-page">
      <PageHeader title="Shop" subtitle="Spend Rozaki on decorations for your avatar." />

      <div className="stack">
        <section className="wallet-card" aria-label="Your Rozaki">
          <div className="wallet-top">
            <RozakiCoin size={44} className="wallet-coin" />
            <div className="wallet-amount">
              <span className="wallet-label">Your Rozaki</span>
              <strong>{formatRozaki(wallet.balance)}</strong>
            </div>
            {wallet.weekend_boost && <span className="chip chip-coin">Weekend boost: messages pay double</span>}
          </div>

          <div className="streak" role="img" aria-label={`Check-in streak: ${wallet.streak} ${wallet.streak === 1 ? "day" : "days"} of 7`}>
            {Array.from({ length: 7 }, (_, i) => (
              <i key={i} className={i < lit ? "on" : ""} />
            ))}
          </div>
          <p className="streak-note">
            {wallet.streak === 0
              ? "Check in each day to build a streak. Longer streaks pay more."
              : `${wallet.streak} ${wallet.streak === 1 ? "day" : "days"} in a row. Seven days pays the most.`}
          </p>

          <div className="wallet-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={claim}
              disabled={claimedToday || busy === "claim"}
            >
              {claimedToday ? "Checked in today" : `Check in for +${wallet.next_claim}`}
            </button>
            <button type="button" className="btn btn-tinted btn-lg" onClick={showActivity}>
              <History size={18} /> Activity
            </button>
          </div>
        </section>

        <section aria-labelledby="earn-title">
          <h2 className="group-title" id="earn-title">Ways to earn</h2>
          <div className="group">
            <div className="row has-tile">
              <span className="tile tile-indigo"><MessageCircle size={17} /></span>
              <span className="row-body">
                <span className="row-title">Chat</span>
                <span className="row-sub">{wallet.message_reward === 2 ? "2 Rozaki per message this weekend." : "1 Rozaki per message, 2 on weekends."}</span>
              </span>
              <span className="chip">{wallet.messages_today} / {wallet.messages_cap} today</span>
            </div>
            <Link to="/achievements" className="row has-tile">
              <span className="tile tile-orange"><Trophy size={17} /></span>
              <span className="row-body">
                <span className="row-title">Achievements</span>
                <span className="row-sub">From 25 up to 1,000 each, by rarity.</span>
              </span>
              <ChevronRight size={16} className="row-chevron" />
            </Link>
            <Link to="/roblox" className="row has-tile">
              <span className="tile tile-red"><Gamepad2 size={17} /></span>
              <span className="row-body">
                <span className="row-title">Verify your Roblox account</span>
                <span className="row-sub">150 Rozaki, once.</span>
              </span>
              <ChevronRight size={16} className="row-chevron" />
            </Link>
            <div className="row has-tile">
              <span className="tile tile-green"><CalendarCheck size={17} /></span>
              <span className="row-body">
                <span className="row-title">Daily check-in</span>
                <span className="row-sub">20 to 55, growing with your streak.</span>
              </span>
            </div>
          </div>
          <p className="group-footer">Rozaki is only for fun. It cannot be bought or turned into real money.</p>
        </section>

        <section aria-labelledby="deco-title">
          <h2 className="group-title" id="deco-title">Avatar decorations</h2>

          <div className="segmented" style={{ "--n": 2, "--i": view === "shop" ? 0 : 1 } as React.CSSProperties} role="group" aria-label="Show">
            <button type="button" aria-pressed={view === "shop"} onClick={() => setView("shop")}>Shop</button>
            <button type="button" aria-pressed={view === "owned"} onClick={() => setView("owned")}>Owned ({owned.size})</button>
          </div>

          <div className="chip-row" role="group" aria-label="Type">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip"
                aria-pressed={filter === item.id}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {items.length === 0 ? (
            <div className="empty">
              <b>{view === "owned" ? "Nothing here yet" : "No decorations match"}</b>
              <p>{view === "owned" ? "Buy a decoration from the shop and it will show up here." : "Try another type."}</p>
              {view === "owned" && (
                <button type="button" className="btn btn-primary" onClick={() => setView("shop")}>Browse the shop</button>
              )}
            </div>
          ) : (
            <div className="shop-grid">
              {items.map((item) => {
                const mine = owned.has(item.id);
                const price = priceOf(item);
                const wearing = equipped === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`deco-card ${wearing ? "wearing" : ""}`}
                    onClick={() => {
                      haptic(6);
                      setProblem("");
                      setOpenId(item.id);
                    }}
                    aria-label={`${item.name}, ${mine ? (wearing ? "wearing" : "owned") : `${price} Rozaki`}`}
                  >
                    <span className="deco-stage">
                      <DecoratedAvatar decoration={item.id} size={64}>
                        <Avatar name={me.name} src={me.avatar} size={64} />
                      </DecoratedAvatar>
                    </span>
                    <span className="deco-name">{item.name}</span>
                    {wearing ? (
                      <span className="chip chip-green">Wearing</span>
                    ) : mine ? (
                      <span className="chip">Owned</span>
                    ) : (
                      <span className={`deco-price ${price > balance ? "short" : ""}`}>
                        <RozakiCoin size={15} />
                        {formatRozaki(price)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <ProfileEffectsShop userId={session.user.id} demo={session.demo === true} name={me.name} avatar={me.avatar} say={say} />
      </div>

      {open && (
        <Sheet title={open.name} onClose={() => setOpenId(null)} className="deco-sheet">
          {(() => {
            const price = priceOf(open);
            const mine = owned.has(open.id);
            const wearing = equipped === open.id;
            const short = price - balance;
            return (
              <div className="deco-detail">
                <div className="deco-hero">
                  <DecoratedAvatar decoration={open.id} size={112}>
                    <Avatar name={me.name} src={me.avatar} size={112} />
                  </DecoratedAvatar>
                </div>
                <div className="deco-copy">
                  <p>{open.blurb}</p>
                  <span className="chip">{open.kind === "animated" ? "Animated" : "Still"}</span>
                </div>

                {problem && <div className="banner banner-error" role="alert">{problem}</div>}

                {mine ? (
                  wearing ? (
                    <button type="button" className="btn btn-tinted btn-lg" disabled={busy !== null} onClick={() => wear(null)}>
                      Take off
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-lg" disabled={busy !== null} onClick={() => wear(open)}>
                      Wear this
                    </button>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-lg"
                      disabled={busy !== null || short > 0}
                      onClick={() => buy(open)}
                    >
                      {short > 0 ? (
                        <>Need {formatRozaki(short)} more</>
                      ) : (
                        <>
                          Buy for <RozakiCoin size={18} /> {formatRozaki(price)}
                        </>
                      )}
                    </button>
                    <p className="deco-balance">
                      You have <RozakiCoin size={14} /> {formatRozaki(balance)}
                      {short <= 0 && <> and will have {formatRozaki(balance - price)} left.</>}
                    </p>
                  </>
                )}
              </div>
            );
          })()}
        </Sheet>
      )}

      {activityOpen && (
        <Sheet title="Activity" onClose={() => setActivityOpen(false)}>
          {activity === null ? (
            <div className="skeleton skeleton-card" aria-busy="true" />
          ) : activity.length === 0 ? (
            <div className="empty">
              <b>No activity yet</b>
              <p>Send a message or check in to see Rozaki arrive here.</p>
            </div>
          ) : (
            <div className="group">
              {activity.map((entry) => (
                <div key={entry.id} className="row">
                  <span className="row-body">
                    <span className="row-title">{ledgerTitle(entry)}</span>
                    <span className="row-sub">{dayFormat.format(new Date(entry.created_at))}</span>
                  </span>
                  <span className={`ledger-amount ${entry.amount < 0 ? "out" : "in"}`}>
                    {entry.amount > 0 ? "+" : ""}
                    {formatRozaki(entry.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      )}

      {toast && (
        <div className={`toast ${toastClosing ? "is-closing" : ""}`} role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
