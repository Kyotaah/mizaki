import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, Bell, ChevronRight, CircleHelp, Gamepad2, MessageCircle, Shield, Sparkles, Trophy, Users, Zap } from "lucide-react";
import type { AppSession } from "../lib/auth";

export function Dashboard({ session }: { session: AppSession }) {
  const display = session.user.email?.split("@")[0] || "Player";
  const today = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase();
  return (
    <div className="dashboard-page">
      <div className="welcome-row"><div><div className="eyebrow">{today} · YOUR SPACE</div><h1>Good to see you, <span>{display}.</span></h1><p>Your gaming world is getting a new home. Let's make it yours.</p></div><div className="welcome-spark"><Sparkles size={23}/></div></div>
      {session.demo && <div className="preview-banner"><div className="preview-banner-icon"><Zap size={18}/></div><div><b>You're exploring MIZAKI preview</b><p>Changes here are local to this browser. Connect Supabase to enable real accounts and cloud profiles.</p></div><span>PREVIEW</span></div>}
      <div className="hero-card"><div className="hero-glow"/><div className="hero-copy"><div className="hero-kicker"><span/> THE NEXT GENERATION GAMING SPACE</div><h2>One hub.<br/><em>Your whole game.</em></h2><p>Your identity, achievements and communities — connected in one beautifully simple place.</p><a href="#roadmap" className="hero-link">Explore what's coming <ArrowUpRight size={16}/></a></div><div className="hero-art"><div className="hero-ring ring-a"/><div className="hero-ring ring-b"/><div className="hero-m">M</div><div className="floating-tag tag-a"><Trophy size={15}/> Progress</div><div className="floating-tag tag-b"><Users size={15}/> Community</div></div><div className="hero-index">01 <span>/ 04</span></div></div>
      <div className="section-heading"><div><span className="eyebrow">YOUR COMMAND CENTER</span><h2>At a glance</h2></div><span className="muted-caption">Your space is just getting started</span></div>
      <div className="stats-grid">
        <div className="stat-card"><div className="stat-icon purple"><Gamepad2 size={19}/></div><span>Games tracked</span><strong>—</strong><small>Connect your gaming profiles</small></div>
        <div className="stat-card"><div className="stat-icon amber"><Trophy size={19}/></div><span>Achievements</span><strong>—</strong><small>Your milestones will live here</small></div>
        <div className="stat-card"><div className="stat-icon blue"><Users size={19}/></div><span>Communities</span><strong>—</strong><small>Find your people soon</small></div>
        <div className="stat-card"><div className="stat-icon green"><BadgeCheck size={19}/></div><span>Player level</span><strong>01</strong><small>Your journey starts here</small></div>
      </div>
      <div className="section-heading roadmap-heading" id="roadmap"><div><span className="eyebrow">THE MIZAKI ECOSYSTEM</span><h2>Built around your game</h2></div><span className="live-pill"><i/> IN DEVELOPMENT</span></div>
      <div className="feature-grid">
        <Link to="/servers" className="feature-card feature-large"><div className="feature-top"><div className="feature-icon"><MessageCircle size={20}/></div><span className="feature-status">BETA · LIVE</span></div><h3>MIZAKI Social</h3><p>Servers, channels, roles and real-time chat. Create a community or join one with an invite.</p><div className="feature-footer"><span>OPEN SERVERS</span><ChevronRight size={17}/></div></Link>
        <article className="feature-card"><div className="feature-top"><div className="feature-icon"><Trophy size={20}/></div><span className="feature-status">PLANNED</span></div><h3>Achievement Lab</h3><p>Track Roblox badges, milestones and collections.</p><div className="feature-footer"><span>TRACK · COLLECT · COMPLETE</span><ChevronRight size={17}/></div></article>
        <article className="feature-card"><div className="feature-top"><div className="feature-icon"><Gamepad2 size={20}/></div><span className="feature-status">PLANNED</span></div><h3>Game Discovery</h3><p>Explore games, guides and player recommendations.</p><div className="feature-footer"><span>EXPLORE · DISCOVER</span><ChevronRight size={17}/></div></article>
        <article className="feature-card"><div className="feature-top"><div className="feature-icon"><Shield size={20}/></div><span className="feature-status">PLANNED</span></div><h3>Player Toolkit</h3><p>Useful tools for players, creators and collectors.</p><div className="feature-footer"><span>TOOLS · UTILITIES</span><ChevronRight size={17}/></div></article>
      </div>
      <div className="bottom-grid"><div className="info-panel"><div className="panel-title"><div><span className="eyebrow">WHAT'S NEXT</span><h3>Our build journey</h3></div><span className="phase-chip">PHASE 02</span></div><div className="journey-line"><div className="journey-step done"><i/><div><b>Visual foundation</b><small>Design system and responsive shell</small></div><span>ACTIVE</span></div><div className="journey-step"><i/><div><b>Player identity</b><small>Accounts and profile setup</small></div><span>NEXT</span></div><div className="journey-step"><i/><div><b>Roblox integration</b><small>Public player and badge tools</small></div><span>UPCOMING</span></div></div></div><div className="info-panel help-panel"><div className="help-icon"><CircleHelp size={21}/></div><h3>Help shape MIZAKI</h3><p>This is an early foundation. Tell us what matters most and help guide what gets built next.</p><a href="mailto:feedback@mizaki.example">Share feedback <ArrowUpRight size={15}/></a><div className="help-decoration"><Bell size={56}/></div></div></div>
    </div>
  );
}