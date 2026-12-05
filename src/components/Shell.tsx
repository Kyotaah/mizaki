import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Award, Bell, ChevronDown, Compass, Gamepad2, LayoutDashboard, LogOut, Menu, MessageCircle, Search, Settings as SettingsIcon, ShieldCheck, UserRound, Wrench, X } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { signOut } from "../lib/auth";

const navItems = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/servers", label: "Servers", icon: MessageCircle },
  { to: "/profile", label: "My profile", icon: UserRound },
  { to: "/roblox", label: "Roblox Connect", icon: Gamepad2 },
  { to: "/achievements", label: "Achievements", icon: Award },
];

const comingSoon = [
  { label: "Discover games", icon: Compass },
  { label: "Player toolkit", icon: Wrench },
  { label: "Game library", icon: Gamepad2 },
];

export function Shell({ session }: { session: AppSession }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Inside a server the page uses the whole screen, like a chat app.
  const inChat = /^\/servers\/[^/]+/.test(pathname);
  const name = session.user.email?.split("@")[0] || "Player";

  async function handleSignOut() {
    await signOut();
    navigate("/auth");
  }

  return (
    <div className={`app-shell ${inChat ? "is-chat" : ""}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">M</div>
          <div><strong>MIZAKI</strong><span>GAMING, CONNECTED.</span></div>
          <button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="workspace-switch"><div className="workspace-dot">M</div><div><b>Personal space</b><small>Player workspace</small></div><ChevronDown size={15}/></div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="nav-list">
          {navItems.map(item => <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setMobileOpen(false)} className={({isActive}) => `nav-link ${isActive ? "active" : ""}`}><item.icon size={18}/><span>{item.label}</span></NavLink>)}
          {comingSoon.map(item => <button key={item.label} className="nav-link nav-disabled" title="Planned for a future phase"><item.icon size={18}/><span>{item.label}</span></button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="beta-card"><div className="beta-icon"><ShieldCheck size={17}/></div><b>Early access</b><p>Servers and chat are live in beta. Your feedback shapes what comes next.</p><span>PHASE 2 · SOCIAL BETA</span></div>
          <NavLink to="/settings" onClick={() => setMobileOpen(false)} className={({isActive}) => `nav-link ${isActive ? "active" : ""}`}><SettingsIcon size={18}/><span>Settings</span></NavLink>
          <button className="nav-link signout-link" onClick={handleSignOut}><LogOut size={18}/><span>Sign out</span></button>
          <div className="user-mini"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div className="user-mini-text"><b>{name}</b><small>{session.demo ? "Preview account" : "MIZAKI member"}</small></div><button className="icon-button" onClick={handleSignOut} aria-label="Sign out"><LogOut size={16}/></button></div>
        </div>
      </aside>
      <main className="main-area" id="main-content" tabIndex={-1}>
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20}/></button>
          <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>MIZAKI Hub</strong></div>
          <div className="topbar-actions"><div className="search-pill"><Search size={16}/><span>Search MIZAKI</span><kbd>⌘ K</kbd></div><button className="icon-button notification-button" aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">{name.slice(0,1).toUpperCase()}</div></div>
        </header>
        <div className="page-content"><Outlet/></div>
        <footer className="app-footer app-footer-main"><span>© 2026 MIZAKI</span><span>Built for players, by players.</span><span className="footer-status"><i/> All systems operational</span></footer>
      </main>
    </div>
  );
}