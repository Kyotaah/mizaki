import { useEffect, useState } from "react";
import { NavLink, Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Award, ChevronRight, Gamepad2, House, LogOut, MessageCircle, Settings as SettingsIcon, Trophy, UserRound } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { signOut } from "../lib/auth";
import { haptic } from "../lib/haptics";
import { Sheet } from "./Sheet";

const navItems = [
  { to: "/", label: "Home", icon: House, end: true, tile: "blue" },
  { to: "/servers", label: "Servers", icon: MessageCircle, tile: "indigo" },
  { to: "/roblox", label: "Roblox", icon: Gamepad2, tile: "red" },
  { to: "/achievements", label: "Achievements", short: "Awards", icon: Trophy, tile: "orange" },
  { to: "/profile", label: "Profile", icon: UserRound, tile: "teal" },
];

type NavState = { scrolled: boolean; collapsed: boolean; title: string };

export function Shell({ session }: { session: AppSession }) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [nav, setNav] = useState<NavState>({ scrolled: false, collapsed: false, title: "" });
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Inside a server the page uses the whole screen, like a chat app.
  const inChat = /^\/servers\/[^/]+/.test(pathname);
  const name = session.user.email?.split("@")[0] || "Player";
  const initial = name.slice(0, 1).toUpperCase();
  const role = session.demo ? "Preview account" : "MIZAKI member";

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
            </NavLink>
          ))}
        </nav>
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
          <button type="button" className="navbar-account" onClick={() => setAccountOpen(true)} aria-label="Account" aria-haspopup="dialog">
            <span className="avatar" style={{ "--size": "34px" } as React.CSSProperties}>{initial}</span>
          </button>
        </header>
        <div className="page-content">
          <div className="page-enter" key={pathname}><Outlet /></div>
        </div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => haptic(6)}
            className={({ isActive }) => `tab-link ${isActive ? "active" : ""}`}
          >
            <item.icon size={24} strokeWidth={1.9} />
            <span>{"short" in item ? item.short : item.label}</span>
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
              <Link to="/profile" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-teal"><UserRound size={17} /></span>
                <span className="row-body"><span className="row-title">Edit profile</span></span>
                <ChevronRight size={16} className="row-chevron" />
              </Link>
              <Link to="/achievements" className="row has-tile" onClick={() => setAccountOpen(false)}>
                <span className="tile tile-orange"><Award size={17} /></span>
                <span className="row-body"><span className="row-title">Achievements</span></span>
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
