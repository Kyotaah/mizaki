import { useEffect, useState } from "react";
import { NavLink, Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Award, ChevronRight, Gamepad2, House, LogOut, Mail, MessageCircle, Settings as SettingsIcon, ShoppingBag, Trophy, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { signOut } from "../lib/auth";
import { haptic } from "../lib/haptics";
import { EconomyProvider, formatRozaki, useEconomy } from "../lib/rozaki";
import { UnreadProvider, useUnread } from "../lib/unread";
import { badgeLabel, unreadSpeech } from "../lib/inbox";
import { UnreadProvider, useUnread } from "../lib/unread";
import { badgeLabel, unreadSpeech } from "../lib/inbox";
import { Sheet } from "./Sheet";
import { WalletPill } from "./WalletPill";
import { RozakiCoin } from "./decorations";
import { loadProfile } from "../lib/profile";

type NavItem = {
  to: string;
  label: string;
  short?: string;
  icon: LucideIcon;
  end?: boolean;
  tile: string;
  /** Shown in the sidebar and account menu only. The phone tab bar keeps five tabs. */
  sidebarOnly?: boolean;
};

const navItems: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true, tile: "blue" },
  { to: "/servers", label: "Servers", icon: MessageCircle, tile: "indigo" },
  { to: "/messages", label: "Messages", icon: Mail, tile: "teal", sidebarOnly: true },
  { to: "/friends", label: "Friends", icon: Users, tile: "indigo", sidebarOnly: true },
  { to: "/roblox", label: "Roblox", icon: Gamepad2, tile: "red" },
  { to: "/achievements", label: "Achievements", short: "Awards", icon: Trophy, tile: "orange" },
  { to: "/shop", label: "Shop", icon: ShoppingBag, tile: "yellow", sidebarOnly: true },
  { to: "/settings", label: "Settings", icon: SettingsIcon, tile: "gray" },
];

const tabItems = navItems.filter((item) => !item.sidebarOnly);

function CountBadge({ count, noun, className = "" }: { count: number; noun: string; className?: string }) {
  const label = badgeLabel(count);
  if (!label) return null;
  return <span className={`count-badge ${className}`} role="img" aria-label={unreadSpeech(count, noun)}>{label}</span>;
}

function CountBadge({ count, noun, className = "" }: { count: number; noun: string; className?: string }) {
  const label = badgeLabel(count);
  if (!label) return null;
  return <span className={`count-badge ${className}`} role="img" aria-label={unreadSpeech(count, noun)}>{label}</span>;
}

type NavState = { scrolled: boolean; collapsed: boolean; title: string };

/** The app frame. Rozaki (the wallet) is provided here so the top bar, the shop and Home all share one balance. */
export function Shell({ session }: { session: AppSession }) {
  return (
    <EconomyProvider session={session}>
      <UnreadProvider session={session}>
        <ShellFrame session={session} />
      </UnreadProvider>
    </EconomyProvider>
  );
}

function ShellFrame({ session }: { session: AppSession }) {
  const { status, wallet } = useEconomy();
  const unread = useUnread();
  const unread = useUnread();
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountUsername, setAccountUsername] = useState("Player");
  const [nav, setNav] = useState<NavState>({ scrolled: false, collapsed: false, title: "" });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Inside a server the page uses the whole screen, like a chat app.
  const inChat = /^\/servers\/[^/]+/.test(pathname) && !/^\/servers\/[^/]+\/settings(?:\/|$)/.test(pathname);
  const name = accountUsername;
  const initial = name.slice(0, 1).toUpperCase();
  const role = session.demo ? "Preview account" : "MIZAKI member";

  useEffect(() => {
    let alive = true;
    void loadProfile(session.user.id, session.user.email)
      .then((profile) => { if (alive) setAccountUsername(profile.username); })
      .catch(() => { if (alive) setAccountUsername("Player"); });
    return () => { alive = false; };
  }, [session.user.id, session.user.email]);

  async function handleSignOut() {
    setAccountOpen(false);
    await signOut();
    navigate("/auth");
  }

  // The top bar shows the page title in small type once the big one scrolls away.
  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const heading = document.querySelector<HTMLElement>(".large-title h1");
      const scrolled = window.scrollY > 4;
      const collapsed = heading ? heading.getBoundingClientRect().bottom < 62 : false;
      const title = heading?.textContent ?? "";
      setNav((current) =>
        current.scrolled === scrolled && current.collapsed === collapsed && current.title === title
          ? current
          : { scrolled, collapsed, title }
      );
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const content = document.querySelector(".page-content");
    const observer = new MutationObserver(schedule);
    if (content) observer.observe(content, { childList: true, subtree: true });
    update();

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={`app-shell ${inChat ? "is-chat" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>

      <aside className="sidebar" aria-label="Sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">M</span>
          <strong>MIZAKI</strong>
        </Link>
        <nav className="side-nav" aria-label="Main">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}
            >
              <span className={`tile tile-${item.tile}`}><item.icon size={17} strokeWidth={2.1} /></span>
              <span>{item.label}</span>
              {item.to === "/messages" && <CountBadge className="count-badge-side" count={unread.messages} noun="unread message" />}
              {item.to === "/friends" && <CountBadge className="count-badge-side" count={unread.requests} noun="friend request" />}
            </NavLink>
          ))}
        </nav>
        <WalletPill className="side-wallet" />
        <button type="button" className="side-account" onClick={() => setAccountOpen(true)} aria-haspopup="dialog">
          <span className="avatar" style={{ "--size": "36px" } as React.CSSProperties}>{initial}</span>
          <span className="side-account-text"><b>{name}</b><small>{role}</small></span>
          <ChevronRight size={16} />
        </button>
      </aside>

      <main className="main-area" id="main-content" tabIndex={-1}>
        <header className="navbar" data-scrolled={nav.scrolled} data-collapsed={nav.collapsed}>
          <Link to="/" className="navbar-brand" aria-label="MIZAKI home"><span className="brand-mark">M</span></Link>
          <span className="navbar-title" aria-hidden="true">{nav.title}</span>
          <div className="navbar-right">
            <WalletPill />
            <button type="button" className="navbar-account" onClick={() => setAccountOpen(true)}
              aria-label={unread.total > 0 ? `Account, ${unreadSpeech(unread.total, "new item")}` : "Account"} aria-haspopup="dialog">
              <span className="avatar" style={{ "--size": "34px" } as React.CSSProperties}>{initial}</span>
              {unread.total > 0 && <span className="count-dot" aria-hidden="true" />}
            </button>
          </div>
        </header>
        <div className="page-content">
          <div className="page-enter" key={pathname}><Outlet /></div>
        </div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {tabItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => haptic(6)}
            className={({ isActive }) => `tab-link ${isActive ? "active" : ""}`}
          >
            <item.icon size={24} strokeWidth={1.9} />
            <span>{item.short ?? item.label}</span>
          </NavLink>
        ))}
      </nav>

      {accountOpen && (
        <Sheet title="Account" onClose={() => setAccountOpen(false)}>
          <div className="account-head">
            <span className="avatar" style={{ "--size": "56px" } as React.CSSProperties}>{initial}</span>
            <div><b>{name}</b><span>{role}</span></div>
          </div>
          <div className="stack-sm">
            <div className="group">
              <Link to="/friends" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-indigo"><Users size={17} /></span>
                <span className="row-body"><span className="row-title">Friends</span></span>
                <CountBadge count={unread.requests} noun="friend request" />
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/messages" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-teal"><Mail size={17} /></span>
                <span className="row-body"><span className="row-title">Messages</span></span>
                <CountBadge count={unread.messages} noun="unread message" />
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/settings?section=profile" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-teal"><SettingsIcon size={17} /></span>
                <span className="row-body"><span className="row-title">Profile</span></span>
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/achievements" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-orange"><Award size={17} /></span>
                <span className="row-body"><span className="row-title">Achievements</span></span>
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/shop" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-yellow"><ShoppingBag size={17} /></span>
                <span className="row-body"><span className="row-title">Shop</span></span>
                {status === "ready" && wallet && (
                  <span className="chip chip-coin"><RozakiCoin size={14} />{formatRozaki(wallet.balance)}</span>
                )}
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/settings" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-gray"><SettingsIcon size={17} /></span>
                <span className="row-body"><span className="row-title">Settings</span></span>
                <ChevronRight size={16} className="row-chevron" />
              </Link>
            </div>
            <div className="group">
              <button type="button" className="row row-danger has-tile" onClick={handleSignOut}>
                <span className="tile tile-red"><LogOut size={17} /></span>
                <span className="row-body"><span className="row-title">Sign out</span></span>
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
