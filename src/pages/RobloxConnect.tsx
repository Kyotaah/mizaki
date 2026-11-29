
import { useState } from "react";
import {
  Search, Gamepad2, ExternalLink, BadgeCheck,
  CalendarDays, AlertCircle, LoaderCircle, UserRound
} from "lucide-react";

interface RobloxPlayer {
  id: number;
  username: string;
  displayName: string;
  description: string;
  avatarUrl: string | null;
  created: string | null;
  isBanned: boolean;
  hasVerifiedBadge: boolean;
  profileUrl: string;
}

export function RobloxConnect() {
  const [username, setUsername] = useState("");
  const [player, setPlayer] = useState<RobloxPlayer | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function searchPlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || loading) return;

    setLoading(true);
    setError("");
    setPlayer(null);

    try {
      const response = await fetch(
        `https://mizaki.my-nataslyn.workers.dev/api/roblox/user?username=${encodeURIComponent(username.trim())}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Player lookup failed.");
      }

      setPlayer(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="roblox-page">
      <style>{`
        .roblox-page{color:#f4f1fa;max-width:1050px;margin:auto}
        .rb-hero{padding:28px;border:1px solid #302640;border-radius:20px;background:radial-gradient(ellipse at 85% 0%,#392052 0%,transparent 55%),#15121b;margin-bottom:24px}
        .rb-kicker{color:#c39af5;font-size:11px;font-weight:800;letter-spacing:2px}
        .rb-hero h1{font-size:clamp(27px,5vw,38px);margin:12px 0 8px}
        .rb-hero p{color:#aaa1b8;line-height:1.6;margin:0;max-width:560px}
        .rb-search{display:flex;gap:10px;margin-top:24px;max-width:650px}
        .rb-search input{flex:1;min-width:0;background:#0e0c13;border:1px solid #40344e;border-radius:12px;padding:14px;color:white;outline:none;font-size:14px}
        .rb-search input:focus{border-color:#a66be8}
        .rb-search button{border:0;border-radius:12px;background:linear-gradient(120deg,#9655d6,#6333a3);color:white;padding:0 20px;font-weight:700;display:flex;align-items:center;gap:8px;justify-content:center}
        .rb-search button:disabled{opacity:.6}
        .rb-error{margin-top:18px;padding:13px;border:1px solid #713e4b;background:#29151d;color:#ffb8c5;border-radius:12px;display:flex;gap:9px;align-items:center}
        .rb-result{border:1px solid #302640;border-radius:18px;background:#15121b;overflow:hidden}
        .rb-result-top{height:95px;background:linear-gradient(120deg,#36204b,#17131f 65%,#55317b)}
        .rb-player{padding:0 24px 24px}
        .rb-avatar{width:112px;height:112px;border-radius:20px;object-fit:cover;background:#28212f;border:4px solid #15121b;margin-top:-54px}
        .rb-name{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-top:14px}
        .rb-name h2{font-size:25px;margin:0}
        .rb-display{color:#aaa1b8;margin-top:5px}
        .rb-id{font-size:12px;color:#82788f;margin-top:12px}
        .rb-description{color:#c4bbce;line-height:1.65;white-space:pre-wrap;margin-top:20px;overflow-wrap:anywhere}
        .rb-meta{display:flex;gap:18px;flex-wrap:wrap;color:#a99fb4;font-size:12px;margin-top:20px}
        .rb-profile-link{display:inline-flex;align-items:center;gap:8px;margin-top:22px;padding:12px 16px;border-radius:11px;background:#342044;color:#e8d5ff;text-decoration:none;font-weight:700;font-size:13px}
        .rb-empty{padding:35px 20px;text-align:center;color:#94899f;border:1px dashed #3b3047;border-radius:16px;margin-top:20px}
        .rb-empty svg{margin-bottom:10px;color:#a879dc}
        @media(max-width:520px){.rb-hero{padding:20px}.rb-search{flex-direction:column}.rb-search button{min-height:46px}.rb-player{padding:0 17px 20px}}
      `}</style>

      <section className="rb-hero">
        <div className="rb-kicker">MIZAKI ECOSYSTEM / ROBLOX</div>
        <h1>Roblox Connect</h1>
        <p>
          Find players, explore their public Roblox profiles,
          and connect your gaming identity with MIZAKI.
        </p>

        <form className="rb-search" onSubmit={searchPlayer}>
          <input
            value={username}
            onChange={e => setUsername(e.target.value)}
            placeholder="Enter a Roblox username..."
            maxLength={20}
            autoComplete="off"
          />
          <button type="submit" disabled={loading || !username.trim()}>
            {loading
              ? <LoaderCircle size={17} className="animate-spin" />
              : <Search size={17} />}
            {loading ? "Searching..." : "Find player"}
          </button>
        </form>

        {error && (
          <div className="rb-error">
            <AlertCircle size={18} />
            {error}
          </div>
        )}
      </section>

      {player ? (
        <section className="rb-result">
          <div className="rb-result-top" />
          <div className="rb-player">
            {player.avatarUrl ? (
              <img className="rb-avatar" src={player.avatarUrl} alt="Roblox avatar" />
            ) : (
              <div className="rb-avatar" />
            )}

            <div className="rb-name">
              <h2>{player.displayName}</h2>
              {player.hasVerifiedBadge && (
                <BadgeCheck size={21} color="#9b70e8" />
              )}
            </div>

            <div className="rb-display">@{player.username}</div>
            <div className="rb-id">ROBLOX ID: {player.id}</div>

            {player.description && (
              <p className="rb-description">{player.description}</p>
            )}

            <div className="rb-meta">
              <span><UserRound size={14} /> Public profile</span>
              {player.created && (
                <span>
                  <CalendarDays size={14} />
                  Joined {new Date(player.created).toLocaleDateString()}
                </span>
              )}
              {player.isBanned && <span>Account banned</span>}
            </div>

            <a
              className="rb-profile-link"
              href={player.profileUrl}
              target="_blank"
              rel="noreferrer"
            >
              View Roblox profile <ExternalLink size={15} />
            </a>
          </div>
        </section>
      ) : !loading && !error ? (
        <div className="rb-empty">
          <Gamepad2 size={32} />
          <div><strong>Ready to find a player?</strong></div>
          <p>Search a Roblox username to see their public profile.</p>
        </div>
      ) : null}
    </div>
  );
}
