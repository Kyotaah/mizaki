import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Gamepad2, MessageCircle, Palette, ShoppingBag, Trophy, UserRound, Users, Zap, Compass, Mic, Wrench } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { listMyServers } from "../lib/chat";
import { formatRozaki, useEconomy } from "../lib/rozaki";
import { PageHeader } from "../components/PageHeader";

type Stats = {
  servers: number | null;
  achievements: number | null;
  robloxName: string | null | undefined;
  username: string | null;
};

function greeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function Dashboard({ session }: { session: AppSession }) {
  const now = new Date();
  const [username, setUsername] = useState<string | null>(session.demo ? "player" : null);
  const caption = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(now);
  const [stats, setStats] = useState<Stats>({ servers: null, achievements: null, robloxName: undefined, username: null });
  const { status: economy, wallet } = useEconomy();
  const showRozaki = economy === "ready" && wallet !== null;

  useEffect(() => {
    if (!supabase || session.demo) return;
    let alive = true;
    const db = supabase;
    const userId = session.user.id;

    async function load() {
      const [servers, achievements, profile] = await Promise.allSettled([
        listMyServers(userId),
        db.from("user_achievements").select("achievement_id", { count: "exact", head: true }).eq("user_id", userId),
        db.from("profiles").select("username, roblox_username").eq("id", userId).maybeSingle(),
      ]);
      if (!alive) return;
      setStats({
        servers: servers.status === "fulfilled" ? servers.value.length : null,
        achievements: achievements.status === "fulfilled" && !achievements.value.error ? achievements.value.count ?? 0 : null,
        robloxName:
          profile.status === "fulfilled" && !profile.value.error
            ? ((profile.value.data as { roblox_username?: string | null } | null)?.roblox_username ?? null)
            : undefined,
        username:
          profile.status === "fulfilled" && !profile.value.error
            ? ((profile.value.data as { username?: string | null } | null)?.username ?? null)
            : null,
      });
      setUsername(
        profile.status === "fulfilled" && !profile.value.error
          ? ((profile.value.data as { username?: string | null } | null)?.username ?? null)
          : null,
      );
    }

    void load();
    return () => {
      alive = false;
    };
  }, [session.demo, session.user.id]);

  const show = (value: number | null) => (value === null ? "–" : String(value));

  return (
    <div className="home">
      <PageHeader title={`${greeting(now)}, ${username || "player"}`} caption={caption} />

      {session.demo && (
        <div className="banner home-banner">
          <Zap size={20} />
          <div>
            <b>You're in preview mode</b>
            <p>Changes stay in this browser. Sign in with a real account to join servers and save your profile.</p>
          </div>
        </div>
      )}

      <section className="hero-feature" aria-labelledby="hero-title">
        <div className="hero-feature-copy">
          <span className="hero-badge">New</span>
          <h2 id="hero-title">Your community, live.</h2>
          <p>Create a server, invite your friends and chat in channels with roles that fit your crew.</p>
          <Link to="/servers" className="btn btn-dark">
            <MessageCircle size={18} /> Open servers
          </Link>
        </div>
        <div className="hero-bubbles" aria-hidden="true">
          <span className="bubble b1"><i /><i /></span>
          <span className="bubble b2"><i /></span>
          <span className="bubble b3"><i /><i /><i /></span>
        </div>
      </section>

      <section className="home-section" aria-label="Your progress">
        <h2 className="section-title">Your progress</h2>
        <div className="widget-grid">
          <Link to="/servers" className="widget link-card">
            <span className="tile tile-indigo"><Users size={17} /></span>
            <strong>{show(stats.servers)}</strong>
            <span className="widget-label">Servers</span>
            <span className="widget-note">{stats.servers === 0 ? "Create or join your first" : "You're a member of"}</span>
          </Link>
          <Link to="/achievements" className="widget link-card">
            <span className="tile tile-orange"><Trophy size={17} /></span>
            <strong>{show(stats.achievements)}</strong>
            <span className="widget-label">Achievements</span>
            <span className="widget-note">Unlocked so far</span>
          </Link>
          {showRozaki && wallet && (
            <Link to="/shop" className="widget link-card">
              <span className="tile tile-yellow"><ShoppingBag size={17} /></span>
              <strong>{formatRozaki(wallet.balance)}</strong>
              <span className="widget-label">Rozaki</span>
              <span className="widget-note">
                {wallet.can_claim ? "Daily check-in is ready" : wallet.weekend_boost ? "Messages pay double today" : "Spend it in the shop"}
              </span>
            </Link>
          )}
          <Link to="/roblox" className={`widget link-card ${showRozaki ? "" : "widget-wide"}`.trim()}>
            <span className="tile tile-red"><Gamepad2 size={17} /></span>
            <strong className="widget-text">{stats.robloxName ? stats.robloxName : stats.robloxName === undefined ? "–" : "Not linked"}</strong>
            <span className="widget-label">Roblox account</span>
            <span className="widget-note">{stats.robloxName ? "Verified and ready" : "Link yours to earn badges"}</span>
          </Link>
        </div>
      </section>

      <section className="home-section" aria-label="Quick actions">
        <h2 className="section-title">Quick actions</h2>
        <div className="group">
          <Link to="/servers" className="row has-tile">
            <span className="tile tile-indigo"><MessageCircle size={17} /></span>
            <span className="row-body"><span className="row-title">Create or join a server</span><span className="row-sub">Start a community or use an invite</span></span>
            <ChevronRight size={16} className="row-chevron" />
          </Link>
          <Link to="/friends" className="row has-tile">
            <span className="tile tile-indigo"><Users size={17} /></span>
            <span className="row-body"><span className="row-title">Find your friends</span><span className="row-sub">Send requests and start conversations</span></span>
            <ChevronRight size={16} className="row-chevron" />
          </Link>
          <Link to="/roblox" className="row has-tile">
            <span className="tile tile-red"><Gamepad2 size={17} /></span>
            <span className="row-body"><span className="row-title">Verify your Roblox account</span><span className="row-sub">Prove it's you with a one-time code</span></span>
            <ChevronRight size={16} className="row-chevron" />
          </Link>
          <Link to="/profile" className="row has-tile">
            <span className="tile tile-teal"><UserRound size={17} /></span>
            <span className="row-body"><span className="row-title">Edit your profile</span><span className="row-sub">Photo, banner and bio</span></span>
            <ChevronRight size={16} className="row-chevron" />
          </Link>
          <Link to="/settings" className="row has-tile">
            <span className="tile tile-gray"><Palette size={17} /></span>
            <span className="row-body"><span className="row-title">Choose your look</span><span className="row-sub">Theme, accent colour and motion</span></span>
            <ChevronRight size={16} className="row-chevron" />
          </Link>
        </div>
      </section>

      <section className="home-section" aria-label="Coming next">
        <h2 className="section-title">Coming next</h2>
        <div className="group">
          <div className="row has-tile">
            <span className="tile tile-pink"><MessageCircle size={17} /></span>
            <span className="row-body"><span className="row-title">Group conversations</span><span className="row-sub">Bring several friends into one private chat</span></span>
            <span className="chip">Planned</span>
          </div>
          <div className="row has-tile">
            <span className="tile tile-green"><Mic size={17} /></span>
            <span className="row-body"><span className="row-title">Voice channels</span><span className="row-sub">Talk while you play</span></span>
            <span className="chip">Planned</span>
          </div>
          <div className="row has-tile">
            <span className="tile tile-blue"><Compass size={17} /></span>
            <span className="row-body"><span className="row-title">Game discovery</span><span className="row-sub">Guides and picks from players</span></span>
            <span className="chip">Planned</span>
          </div>
          <div className="row has-tile">
            <span className="tile tile-gray"><Wrench size={17} /></span>
            <span className="row-body"><span className="row-title">Player toolkit</span><span className="row-sub">Handy tools for creators and collectors</span></span>
            <span className="chip">Planned</span>
          </div>
        </div>
      </section>
    </div>
  );
}
