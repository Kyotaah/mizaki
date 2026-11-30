
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import {
  Search, Gamepad2, ExternalLink, BadgeCheck,
  CalendarDays, AlertCircle, LoaderCircle, UserRound,
  ShieldCheck, Copy, Check, Clock, RefreshCw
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

interface LinkedAccount {
  roblox_user_id: number;
  roblox_username: string;
  roblox_verified_at: string;
}

interface RobloxActivity {
  status: "offline" | "online" | "in_game" | "in_studio" | "unavailable";
  lastLocation: string | null;
  gameName: string | null;
  gameUrl: string | null;
  gameThumbnailUrl?: string | null;
  playing?: number | null;
  maxPlayers?: number | null;
  visits?: number | null;
  gameDescription?: string | null;
  creatorName?: string | null;
  genre?: string | null;
}

export function RobloxConnect() {
  const [username, setUsername] = useState("");
  const [player, setPlayer] = useState<RobloxPlayer | null>(null);
  const [activity, setActivity] = useState<RobloxActivity | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityUpdatedAt, setActivityUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [linked, setLinked] = useState<LinkedAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifyMessage, setVerifyMessage] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    async function loadLinked() {
      const { data: { user } } = await supabase!.auth.getUser();
      if (!user) return;

      const { data } = await supabase!
        .from("profiles")
        .select("roblox_user_id, roblox_username, roblox_verified_at")
        .eq("id", user.id)
        .maybeSingle();

      if (data?.roblox_user_id) {
        const account = data as LinkedAccount;
        setLinked(account);
        try {
          const response = await fetch(`/api/roblox/user?username=${encodeURIComponent(account.roblox_username)}`);
          if (response.ok) setPlayer(await response.json() as RobloxPlayer);
        } catch {
          // The linked account summary remains available if Roblox is temporarily unavailable.
        }
      }
    }

    loadLinked();
  }, []);

  useEffect(() => {
    if (!player?.id) {
      setActivity(null);
      return;
    }

    let cancelled = false;
    async function loadActivity() {
      setActivityLoading(true);
      try {
        const response = await fetch(`/api/roblox/presence?userId=${encodeURIComponent(player!.id)}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Activity unavailable");
        const data = await response.json() as RobloxActivity;
        if (!cancelled) {
          setActivity(data);
          setActivityUpdatedAt(new Date());
        }
      } catch {
        if (!cancelled) setActivity({ status: "unavailable", lastLocation: null, gameName: null, gameUrl: null });
      } finally {
        if (!cancelled) setActivityLoading(false);
      }
    }

    loadActivity();
    const interval = window.setInterval(loadActivity, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [player?.id]);

  useEffect(() => {
    if (!expiresAt) {
      setSecondsLeft(0);
      return;
    }

    const update = () => {
      setSecondsLeft(
        Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000))
      );
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  async function apiPost(path: string, body: object = {}) {
    if (!supabase) throw new Error("MIZAKI authentication is unavailable.");

    const { data: { session } } = await supabase.auth.getSession();

    if (!session) {
      throw new Error("Please sign in to MIZAKI first.");
    }

    const response = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

 if (!response.ok) {
  throw new Error(
    `${data.error || "Request failed."} (HTTP ${response.status})\n${data.details || ""}`
  );
}

    return data;
  }

  async function searchPlayer(e: FormEvent) {
    e.preventDefault();
    if (!username.trim() || loading) return;

    setLoading(true);
    setError("");
    setPlayer(null);

    try {
      const response = await fetch(
        `/api/roblox/user?username=${encodeURIComponent(username.trim())}`
      );
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Player lookup failed.");
      setPlayer(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function startVerification() {
    if (!player || busy) return;

    setBusy(true);
    setVerifyMessage("");

    try {
      const data = await apiPost("/api/roblox/verification/start", {
        username: player.username,
      });

      setCode(data.code);
      setExpiresAt(data.expiresAt);
      setVerifyMessage("Code generated! Add it to your Roblox profile description.");
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : "Could not generate code."
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmVerification() {
    if (busy || !code || secondsLeft <= 0) return;

    setBusy(true);
    setVerifyMessage("");

    try {
      const data = await apiPost("/api/roblox/verification/confirm");

      setLinked({
        roblox_user_id: data.robloxUserId,
        roblox_username: data.robloxUsername,
        roblox_verified_at: data.verifiedAt,
      });

      setCode("");
      setExpiresAt("");
      setVerifyMessage("Your Roblox account is now linked!");
    } catch (err) {
      setVerifyMessage(
        err instanceof Error ? err.message : "Verification failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setVerifyMessage("Copy failed. Please select and copy the code manually.");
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
        .rb-search button,.rb-action{border:0;border-radius:12px;background:linear-gradient(120deg,#9655d6,#6333a3);color:white;padding:13px 18px;font-weight:700;display:inline-flex;align-items:center;gap:8px;justify-content:center;cursor:pointer}
        .rb-search button:disabled,.rb-action:disabled{opacity:.6;cursor:not-allowed}
        .rb-error,.rb-message{margin-top:16px;padding:13px;border:1px solid #713e4b;background:#29151d;color:#ffb8c5;border-radius:12px}
        .rb-message{border-color:#49345f;background:#21182c;color:#d9c1f4;line-height:1.5}
        .rb-result,.rb-verify{border:1px solid #302640;border-radius:18px;background:#15121b;overflow:hidden;margin-bottom:20px}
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
        .rb-verify{padding:23px}
        .rb-verify h2{margin:0 0 9px;font-size:20px}
        .rb-verify p{color:#aaa1b8;line-height:1.6;font-size:13px}
        .rb-code{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#0e0c13;border:1px dashed #76549a;border-radius:12px;padding:15px;margin:17px 0;overflow-wrap:anywhere}
        .rb-code strong{font-size:16px;letter-spacing:1px;color:#d9baff;overflow-wrap:anywhere}
        .rb-countdown{display:flex;align-items:center;gap:7px;color:#e5c6a1;font-size:13px;margin:12px 0}
        .rb-linked{padding:20px;border:1px solid #315e49;background:#14251d;border-radius:16px;margin-bottom:20px}
        .rb-linked strong{color:#a6e6bd}
        .rb-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:17px}
        @media(max-width:520px){.rb-hero{padding:20px}.rb-search{flex-direction:column}.rb-search button{min-height:46px}.rb-player{padding:0 17px 20px}.rb-verify{padding:18px}.rb-code{align-items:flex-start;flex-direction:column}}
      `}</style>

      <section className="rb-hero">
        <div className="rb-kicker">MIZAKI ECOSYSTEM / ROBLOX</div>
        <h1>Roblox Connect</h1>
        <p>Find players, explore public profiles, and securely connect your Roblox identity with MIZAKI.</p>

        <form className="rb-search" onSubmit={searchPlayer}>
          <input
            value={username}
            onChange={e => setUsername(e.target.value)}
            placeholder="Enter a Roblox username..."
            maxLength={20}
            autoComplete="off"
          />
          <button type="submit" disabled={loading || !username.trim()}>
            {loading ? <LoaderCircle size={17} /> : <Search size={17} />}
            {loading ? "Searching..." : "Find player"}
          </button>
        </form>

        {error && <div className="rb-error"><AlertCircle size={18} /> {error}</div>}
      </section>

      {linked && (
        <section className="rb-linked">
          <div><ShieldCheck size={20} /> <strong>Roblox account verified and linked</strong></div>
          <p>@{linked.roblox_username} · Roblox ID {linked.roblox_user_id}</p>
          <small>Verified {new Date(linked.roblox_verified_at).toLocaleString()}</small>
        </section>
      )}

      {player && (
        <>
          <section className="rb-result">
            <div className="rb-result-top" />
            <div className="rb-player">
              {player.avatarUrl && <img className="rb-avatar" src={player.avatarUrl} alt="Roblox avatar" />}
              <div className="rb-name">
                <h2>{player.displayName}</h2>
                {player.hasVerifiedBadge && <BadgeCheck size={21} color="#9b70e8" />}
              </div>
              <div className="rb-display">@{player.username}</div>
              <div className="rb-id">ROBLOX ID: {player.id}</div>
              {player.description && <p className="rb-description">{player.description}</p>}
              <div className="rb-meta">
                <span><UserRound size={14} /> Public profile</span>
                {player.created && <span><CalendarDays size={14} /> Joined {new Date(player.created).toLocaleDateString()}</span>}
                {player.isBanned && <span>Account banned</span>}
              </div>
              <a className="rb-profile-link" href={player.profileUrl} target="_blank" rel="noreferrer">
                View Roblox profile <ExternalLink size={15} />
              </a>
            </div>
          </section>

          <section className="rb-verify" style={{ marginTop: -8 }}>
            <h2><Gamepad2 size={20} /> Roblox Activity</h2>
            {activityLoading && !activity && <p>Loading live Roblox activity…</p>}
            {!activity || activity.status === "unavailable" ? (
              <p>Presence is unavailable or hidden by Roblox privacy settings.</p>
            ) : activity.status === "offline" ? (
              <p>⚪ Offline or presence not shared.</p>
            ) : activity.status === "online" ? (
              <p style={{ color: "#a6e6bd" }}>🟢 Online</p>
            ) : activity.status === "in_studio" ? (
              <p style={{ color: "#d9baff" }}>🟣 Creating in Roblox Studio</p>
            ) : (
              <div style={{ display: "flex", gap: 15, alignItems: "flex-start", flexWrap: "wrap" }}>
                {activity.gameThumbnailUrl && <img src={activity.gameThumbnailUrl} alt="" loading="lazy" style={{ width: 112, height: 112, borderRadius: 14, objectFit: "cover" }} />}
                <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                  <p style={{ color: "#a6e6bd", marginTop: 0 }}>🟢 Playing <strong>{activity.gameName || activity.lastLocation || "a Roblox experience"}</strong></p>
                  {activity.gameUrl && <a className="rb-profile-link" href={activity.gameUrl} target="_blank" rel="noreferrer">View game <ExternalLink size={14} /></a>}
                  {(activity.playing !== null && activity.playing !== undefined) && <p>👥 {activity.playing.toLocaleString()} playing now{typeof activity.maxPlayers === "number" ? ` · ${activity.maxPlayers.toLocaleString()} max per server` : ""}</p>}
                  {typeof activity.visits === "number" && <p>▶ {activity.visits.toLocaleString()} visits</p>}
                  {(activity.creatorName || activity.genre) && <p>{activity.creatorName ? `By ${activity.creatorName}` : ""}{activity.creatorName && activity.genre ? " · " : ""}{activity.genre || ""}</p>}
                  {activity.gameDescription && <p style={{ whiteSpace: "pre-wrap" }}>{activity.gameDescription.length > 220 ? `${activity.gameDescription.slice(0, 220).trim()}…` : activity.gameDescription}</p>}
                </div>
              </div>
            )}
            <small style={{ color: "#82788f" }}>{activityUpdatedAt ? `Auto-refreshes every 60 seconds · Updated ${activityUpdatedAt.toLocaleTimeString()}` : "Auto-refreshes every 60 seconds"}</small>
          </section>

          {!linked && (
            <section className="rb-verify">
              <h2><ShieldCheck size={20} /> Verify account ownership</h2>
              <p>Generate a private code, add it to this Roblox account's profile description, then return here to confirm.</p>

              {!code ? (
                <button className="rb-action" onClick={startVerification} disabled={busy}>
                  {busy ? <LoaderCircle size={17} /> : <ShieldCheck size={17} />}
                  Generate verification code
                </button>
              ) : (
                <>
                  <div className="rb-code">
                    <strong>{code}</strong>
                    <button className="rb-action" onClick={copyCode}>
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                      {copied ? "Copied" : "Copy code"}
                    </button>
                  </div>

                  <div className="rb-countdown">
                    <Clock size={16} />
                    {secondsLeft > 0
                      ? `Code expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`
                      : "Code expired. Generate a new one."}
                  </div>

                  <ol>
                    <li>Copy the code above.</li>
                    <li>Open your Roblox profile and edit your About description.</li>
                    <li>Paste the code into the description and save it.</li>
                    <li>Return here and confirm ownership.</li>
                  </ol>

                  <div className="rb-actions">
                    <a className="rb-profile-link" href={player.profileUrl} target="_blank" rel="noreferrer">
                      Open Roblox profile <ExternalLink size={15} />
                    </a>
                    <button className="rb-action" onClick={confirmVerification} disabled={busy || secondsLeft <= 0}>
                      {busy ? <LoaderCircle size={17} /> : <Check size={17} />}
                      Confirm ownership
                    </button>
                    {secondsLeft <= 0 && (
                      <button className="rb-action" onClick={startVerification} disabled={busy}>
                        <RefreshCw size={16} /> Generate new code
                      </button>
                    )}
                  </div>
                </>
              )}

              {verifyMessage && <div className="rb-message">{verifyMessage}</div>}
            </section>
          )}
        </>
      )}

      {!player && !loading && !error && (
        <div className="rb-empty">
          <Gamepad2 size={32} />
          <div><strong>Ready to find a player?</strong></div>
          <p>Search a Roblox username to see their public profile and start verification.</p>
        </div>
      )}
    </div>
  );
}
