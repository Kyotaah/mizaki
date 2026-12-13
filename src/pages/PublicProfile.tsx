
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Award, BadgeCheck, ChevronRight, ExternalLink, Gamepad2, MessageCircle, Music2, ShieldCheck, Trophy, UserRoundX } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { profileAppearanceStyle, type MizakiProfile } from "../lib/profile";
import { RobloxActivityCard, type RobloxActivity } from "../components/RobloxActivityCard";
import { RobloxAltAccountSheet, type PublicRobloxAltAccount } from "../components/RobloxAltAccountSheet";
import { AchievementIcon } from "../components/Glyph";
import { DecoratedAvatar, ProfileAura, profileTone } from "../components/decorations";
import { ProfileEffectLayer } from "../components/profile-effects/ProfileEffectLayer";
import { loadEffectFor } from "../lib/profileEffects";
import { loadDecorationFor } from "../lib/rozaki";
import { friendlyError, startDirectMessage } from "../lib/chat";
import { useShowcase } from "../lib/showcase";
import { GameBadgesRow, LastGameCard, RobloxBadgesRow } from "../components/RobloxShowcase";
import "./mochy-presence.css";

type PublicProfileData = MizakiProfile & {
  roblox_user_id: number | null;
  roblox_username: string | null;
  roblox_verified_at: string | null;
};

type RobloxPublicData = {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string;
  hasVerifiedBadge: boolean;
  created: string | null;
  friendsCount: number | null;
  followersCount: number | null;
  followingCount: number | null;
};

type RobloxPresence = RobloxActivity;
type PublicRobloxAlt = PublicRobloxAltAccount;

type PublicActivity = {
  sourceKey: "manual" | "android-usage" | "mochy" | "game-sdk";
  activityKey: string;
  activityType: "game" | "app" | "music" | "custom";
  appId: string;
  appName: string;
  details: string;
  state: string;
  startedAt: string;
  updatedAt: string;
  expiresAt: string;
};

type PublicMochyPresence = {
  track_title: string;
  artist: string;
  album: string;
  playback_state: "playing" | "paused" | "buffering";
  duration_ms: number | string;
  position_ms: number | string;
  artwork_url: string | null;
  updated_at: string;
  expires_at: string;
};

type MochyLyricLine = { timeMs: number | null; text: string };

function parseMochyLrc(value: string): MochyLyricLine[] {
  const parsed: MochyLyricLine[] = [];
  for (const rawLine of value.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const text = rawLine.replace(/\[[^\]]+\]/g, "").trim();
    if (!text) continue;
    if (timestamps.length === 0) {
      parsed.push({ timeMs: null, text });
      continue;
    }
    for (const stamp of timestamps) {
      const minutes = Number(stamp[1]);
      const seconds = Number(stamp[2]);
      const fraction = (stamp[3] || "0").padEnd(3, "0").slice(0, 3);
      parsed.push({ timeMs: (minutes * 60 + seconds) * 1000 + Number(fraction), text });
    }
  }
  return parsed.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
}

function normalizeLyricsMatch(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function formatMochyTime(valueMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(valueMs / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

type PublicAchievement = {
  id: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  unlocked_at: string | null;
};

/** This page is a shareable link, so it works without signing in and brings its own frame. */
function PublicFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="public-profile-page public-standalone">
      <header className="public-bar">
        <Link to="/" className="brand" aria-label="MIZAKI home">
          <span className="brand-mark">M</span>
          <strong>MIZAKI</strong>
        </Link>
        <Link className="btn btn-tinted btn-sm" to="/">Open MIZAKI</Link>
      </header>
      {children}
    </div>
  );
}

export function PublicProfile({ session }: { session: AppSession | null }) {
  const navigate = useNavigate();
  const { username } = useParams<{ username: string }>();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [robloxPlayer, setRobloxPlayer] = useState<RobloxPublicData | null>(null);
  const [robloxPresence, setRobloxPresence] = useState<RobloxPresence | null>(null);
  const [robloxPresenceUpdatedAt, setRobloxPresenceUpdatedAt] = useState<Date | null>(null);
  const [robloxAltAccounts, setRobloxAltAccounts] = useState<PublicRobloxAlt[]>([]);
  const [robloxAltPresence, setRobloxAltPresence] = useState<Record<number, RobloxPresence>>({});
  const [mochyPresence, setMochyPresence] = useState<PublicMochyPresence | null>(null);
  const [sharedActivities, setSharedActivities] = useState<PublicActivity[]>([]);
  const [mochyLyrics, setMochyLyrics] = useState<MochyLyricLine[]>([]);
  const [mochyLyricsSynced, setMochyLyricsSynced] = useState(false);
  const [mochyLyricsLoading, setMochyLyricsLoading] = useState(false);
  const [mochyClock, setMochyClock] = useState(Date.now());
  const [selectedAltAccount, setSelectedAltAccount] = useState<PublicRobloxAlt | null>(null);
  const [achievements, setAchievements] = useState<PublicAchievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [decoration, setDecoration] = useState<string | null>(null);
  const [effect, setEffect] = useState<string | null>(null);
  const [dmBusy, setDmBusy] = useState(false);
  const [dmError, setDmError] = useState("");

  const profileId = profile?.id;
  const showcase = useShowcase(profileId, profile?.roblox_user_id);
  const showcaseWaiting = (showcase.loading || showcase.refreshing) && !showcase.showcase;

  useEffect(() => {
    const client = supabase;
    if (!profileId || !client) {
      setMochyPresence(null);
      return;
    }
    let cancelled = false;
    const loadMochyPresence = async () => {
      const { data, error: presenceError } = await client
        .from("mochy_presence")
        .select("track_title, artist, album, playback_state, duration_ms, position_ms, artwork_url, updated_at, expires_at")
        .eq("user_id", profileId)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (cancelled) return;
      if (presenceError || !data) {
        setMochyPresence(null);
        return;
      }
      setMochyPresence(data as PublicMochyPresence);
    };
    void loadMochyPresence();
    const interval = window.setInterval(() => void loadMochyPresence(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [profileId, session?.user.id]);

  useEffect(() => {
    if (!profileId) {
      setSharedActivities([]);
      return;
    }
    let cancelled = false;
    let busy = false;
    const loadActivities = async () => {
      if (cancelled || busy) return;
      busy = true;
      try {
        const headers: Record<string, string> = {};
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          const token = data.session?.access_token;
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const response = await fetch(`/api/presence/profile?userId=${encodeURIComponent(profileId)}`, {
          cache: "no-store",
          headers,
        });
        if (!response.ok) throw new Error("Activity is unavailable.");
        const result = await response.json() as { activities?: PublicActivity[] };
        if (!cancelled) {
          // Mochy keeps its richer album-art/progress/lyrics card; all other sources use the shared activity layout.
          setSharedActivities((result.activities || []).filter((activity) => activity.sourceKey !== "mochy"));
        }
      } catch {
        if (!cancelled) setSharedActivities([]);
      } finally {
        busy = false;
      }
    };
    void loadActivities();
    const interval = window.setInterval(() => void loadActivities(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [profileId, session?.user.id]);

  useEffect(() => {
    if (!mochyPresence || mochyPresence.playback_state !== "playing") return;
    const timer = window.setInterval(() => setMochyClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [mochyPresence?.track_title, mochyPresence?.updated_at, mochyPresence?.playback_state]);

  useEffect(() => {
    if (!mochyPresence) {
      setMochyLyrics([]);
      setMochyLyricsSynced(false);
      setMochyLyricsLoading(false);
      return;
    }
    const controller = new AbortController();
    const trackTitle = mochyPresence.track_title.trim();
    const artist = mochyPresence.artist.trim();
    if (!trackTitle || !artist) {
      setMochyLyrics([]);
      setMochyLyricsSynced(false);
      setMochyLyricsLoading(false);
      return;
    }

    setMochyLyrics([]);
    setMochyLyricsSynced(false);
    setMochyLyricsLoading(true);
    const loadLyrics = async () => {
      try {
        const params = new URLSearchParams({
          track_name: trackTitle,
          artist_name: artist,
        });
        if (mochyPresence.album.trim()) params.set("album_name", mochyPresence.album.trim());
        const response = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
          signal: controller.signal,
          headers: { "X-User-Agent": "MIZAKI Web/1.0 (https://github.com/Kyotaah/mizaki)" },
        });
        if (!response.ok) throw new Error("Lyrics lookup unavailable");
        const records = await response.json() as {
          trackName?: string;
          artistName?: string;
          albumName?: string;
          syncedLyrics?: string | null;
          plainLyrics?: string | null;
        }[];
        const targetTitle = normalizeLyricsMatch(trackTitle);
        const targetArtist = normalizeLyricsMatch(artist);
        const matching = records.filter((record) =>
          normalizeLyricsMatch(record.trackName || "") === targetTitle &&
          (() => {
            const foundArtist = normalizeLyricsMatch(record.artistName || "");
            return foundArtist === targetArtist || foundArtist.includes(targetArtist) || targetArtist.includes(foundArtist);
          })()
        );
        const targetAlbum = normalizeLyricsMatch(mochyPresence.album);
        const record = matching.find((item) =>
          targetAlbum && normalizeLyricsMatch(item.albumName || "") === targetAlbum
        ) || matching[0];
        const rawLyrics = record?.syncedLyrics || record?.plainLyrics || "";
        const parsed = parseMochyLrc(rawLyrics);
        if (!controller.signal.aborted) {
          setMochyLyrics(parsed);
          setMochyLyricsSynced(Boolean(record?.syncedLyrics && parsed.some((line) => line.timeMs !== null)));
        }
      } catch {
        if (!controller.signal.aborted) {
          setMochyLyrics([]);
          setMochyLyricsSynced(false);
        }
      } finally {
        if (!controller.signal.aborted) setMochyLyricsLoading(false);
      }
    };
    void loadLyrics();
    return () => controller.abort();
  }, [mochyPresence?.track_title, mochyPresence?.artist, mochyPresence?.album]);

  useEffect(() => {
    if (!profileId) return;
    let current = true;
    loadDecorationFor(profileId).then((id) => current && setDecoration(id));
    loadEffectFor(profileId).then((id) => current && setEffect(id));
    return () => {
      current = false;
    };
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;

    async function loadPublicProfile() {
      if (!supabase || !username) {
        setError("This profile could not be loaded.");
        setLoading(false);
        return;
      }

      try {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("id, username, display_name, bio, avatar_url, banner_url, profile_appearance, roblox_user_id, roblox_username, roblox_verified_at")
          .ilike("username", username)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!data) throw new Error("Player not found.");

        const publicProfile = data as PublicProfileData;

        const [earnedResult, secretsResponse] = await Promise.all([
          supabase
            .from("user_achievements")
            .select("achievement_id, unlocked_at")
            .eq("user_id", publicProfile.id),

          fetch(
            `/api/achievements/earned-secrets?user_id=${encodeURIComponent(publicProfile.id)}`
          ),
        ]);

        if (earnedResult.error) throw earnedResult.error;

        if (!secretsResponse.ok) {
          throw new Error("Could not load earned secret achievements.");
        }

        const secretsData = await secretsResponse.json() as {
          success: boolean;
          achievements: PublicAchievement[];
          error?: string;
        };

        if (!secretsData.success) {
          throw new Error(
            secretsData.error || "Could not load secret achievements."
          );
        }

        const earnedRows = (earnedResult.data || []) as {
          achievement_id: string;
          unlocked_at: string;
        }[];

        let regularAchievements: PublicAchievement[] = [];

        if (earnedRows.length > 0) {
          const achievementIds = earnedRows.map(
            (item) => item.achievement_id
          );

          const { data: definitions, error: definitionsError } =
            await supabase
              .from("achievement_definitions")
              .select("id, name, description, category, rarity, icon")
              .in("id", achievementIds);

          if (definitionsError) throw definitionsError;

          const unlockedAtById = new Map(
            earnedRows.map((item) => [
              item.achievement_id,
              item.unlocked_at,
            ])
          );

          regularAchievements = (
            (definitions || []) as Omit<PublicAchievement, "unlocked_at">[]
          ).map((item) => ({
            ...item,
            unlocked_at: unlockedAtById.get(item.id) || null,
          }));
        }

        const regularIds = new Set(
          regularAchievements.map((item) => item.id)
        );

        const secretAchievements = (
          secretsData.achievements || []
        ).filter((item) => !regularIds.has(item.id));

        if (!cancelled) {
          setProfile(publicProfile);
          setAchievements([
            ...regularAchievements,
            ...secretAchievements,
          ]);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load this profile."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPublicProfile();

    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    let cancelled = false;
    async function loadRobloxProfile() {
      if (!profile?.roblox_username) { setRobloxPlayer(null); return; }
      try {
        const response = await fetch(`/api/roblox/user?username=${encodeURIComponent(profile.roblox_username)}`);
        if (!response.ok) return;
        const data = await response.json() as RobloxPublicData;
        if (!cancelled) setRobloxPlayer(data);
      } catch { /* Keep the verified link visible if Roblox is unavailable. */ }
    }
    loadRobloxProfile();
    return () => { cancelled = true; };
  }, [profile?.roblox_username]);

  useEffect(() => {
    const memberId = profile?.id;
    if (!memberId || !supabase) {
      setRobloxAltAccounts([]);
      setRobloxAltPresence({});
      return;
    }
    let cancelled = false;
    async function loadAltAccounts() {
      const { data, error: altError } = await supabase!
        .from("roblox_alt_accounts")
        .select("id, roblox_user_id, roblox_username")
        .eq("user_id", memberId)
        .order("created_at", { ascending: true });
      if (!cancelled && !altError) setRobloxAltAccounts((data || []) as PublicRobloxAlt[]);
    }
    void loadAltAccounts();
    return () => { cancelled = true; };
  }, [profile?.id]);

  useEffect(() => {
    if (robloxAltAccounts.length === 0) {
      setRobloxAltPresence({});
      return;
    }
    let cancelled = false;
    let inFlight = false;
    async function refreshAltPresence() {
      if (cancelled || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      const results = await Promise.all(robloxAltAccounts.map(async (account) => {
        try {
          const response = await fetch("/api/roblox/presence?userId=" + encodeURIComponent(String(account.roblox_user_id)), { cache: "no-store" });
          if (!response.ok) return null;
          return { userId: account.roblox_user_id, activity: await response.json() as RobloxPresence };
        } catch { return null; }
      }));
      if (!cancelled) {
        setRobloxAltPresence((current) => {
          const next = { ...current };
          for (const result of results) if (result) next[result.userId] = result.activity;
          return next;
        });
      }
      inFlight = false;
    }
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshAltPresence();
    };
    void refreshAltPresence();
    const interval = window.setInterval(() => void refreshAltPresence(), 20_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [robloxAltAccounts]);

  useEffect(() => {
    const robloxUserId = profile?.roblox_user_id;
    if (!robloxUserId) {
      setRobloxPresence(null);
      setRobloxPresenceUpdatedAt(null);
      return;
    }

    const encodedRobloxUserId = encodeURIComponent(String(robloxUserId));
    let cancelled = false;
    let inFlight = false;

    async function loadRobloxPresence() {
      if (cancelled || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;

      try {
        const response = await fetch(
          `/api/roblox/presence?userId=${encodedRobloxUserId}`,
          { cache: "no-store" }
        );
        if (!response.ok) throw new Error("Presence unavailable");
        const data = await response.json() as RobloxPresence;
        if (!cancelled) {
          setRobloxPresence(data);
          setRobloxPresenceUpdatedAt(new Date());
        }
      } catch {
        // Keep the last known activity on transient errors; only show unavailable on first load.
        if (!cancelled) {
          setRobloxPresence((current) => current ?? {
            status: "unavailable",
            lastLocation: null,
            gameName: null,
            gameUrl: null,
            gameThumbnailUrl: null,
          });
        }
      } finally {
        inFlight = false;
      }
    }

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadRobloxPresence();
    };

    void loadRobloxPresence();
    const refreshInterval = window.setInterval(() => void loadRobloxPresence(), 20_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(refreshInterval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [profile?.roblox_user_id]);

  const mochyDurationMs = mochyPresence ? Number(mochyPresence.duration_ms) || 0 : 0;
  const mochyBasePositionMs = mochyPresence ? Number(mochyPresence.position_ms) || 0 : 0;
  const mochyElapsedMs = mochyPresence?.playback_state === "playing"
    ? Math.max(0, mochyClock - new Date(mochyPresence.updated_at).getTime())
    : 0;
  const mochyPositionMs = mochyPresence
    ? Math.min(mochyDurationMs || Number.MAX_SAFE_INTEGER, mochyBasePositionMs + mochyElapsedMs)
    : 0;
  const mochyProgress = mochyDurationMs > 0
    ? Math.min(100, (mochyPositionMs / mochyDurationMs) * 100)
    : 0;
  let activeMochyLyricIndex = -1;
  if (mochyLyricsSynced) {
    for (let index = 0; index < mochyLyrics.length; index += 1) {
      const timeMs = mochyLyrics[index].timeMs;
      if (timeMs !== null && timeMs <= mochyPositionMs) activeMochyLyricIndex = index;
      else if (timeMs !== null && timeMs > mochyPositionMs) break;
    }
  }
  const visibleMochyLyrics = mochyLyricsSynced
    ? mochyLyrics.slice(Math.max(0, activeMochyLyricIndex - 1), Math.max(0, activeMochyLyricIndex - 1) + 3)
    : mochyLyrics.slice(0, 3);

  async function messagePlayer() {
    if (!profile || !session || session.demo || session.user.id === profile.id || dmBusy) return;
    setDmBusy(true);
    setDmError("");
    try {
      const conversationId = await startDirectMessage(profile.username);
      navigate(`/messages/${conversationId}`);
    } catch (failure) {
      setDmError(friendlyError(failure));
    } finally {
      setDmBusy(false);
    }
  }

  if (loading) {
    return (
      <PublicFrame>
        <div className="profile-layout" aria-busy="true" aria-label="Loading profile">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
      </PublicFrame>
    );
  }

  if (error || !profile) {
    return (
      <PublicFrame>
        <div className="empty">
          <span className="tile tile-xl tile-gray"><UserRoundX size={26} /></span>
          <b>Player not found</b>
          <span>{error || "This MIZAKI profile doesn't exist."}</span>
        </div>
      </PublicFrame>
    );
  }

  return (
    <PublicFrame>
      <div className="profile-layout">
        <section className={`profile-preview-card profile-studio-preview ${decoration ? "has-deco" : ""}`} style={{ ...profileAppearanceStyle(profile.profile_appearance), ...profileTone(decoration) }} data-profile-effect={profile.profile_appearance.effect} data-profile-layout={profile.profile_appearance.layout} aria-label={`${profile.display_name}'s profile`}>
          <div
            className="profile-cover"
            style={profile.banner_url ? { backgroundImage: `url("${profile.banner_url}")` } : undefined}
          >
            <ProfileAura decoration={decoration} />
            <ProfileEffectLayer effect={effect} />
          </div>

          <div className="profile-avatar-wrap">
            <DecoratedAvatar as="div" block className="profile-avatar" size={88} decoration={decoration}>
              {profile.avatar_url ? (
                <span className="profile-avatar-image static">
                  <img src={profile.avatar_url} alt={`${profile.display_name}'s avatar`} />
                </span>
              ) : (
                <span className="profile-avatar-letter">{(profile.display_name || "M").slice(0, 1).toUpperCase()}</span>
              )}
            </DecoratedAvatar>
          </div>

          <div className="profile-preview-body">
            <h1>{profile.display_name}</h1>
            <span className="profile-handle">@{profile.username}</span>
            <p>{profile.bio || "No bio yet."}</p>
            <div className="profile-preview-meta">
              <span className="chip"><ShieldCheck size={14} /> MIZAKI player</span>
              <span className="chip"><Gamepad2 size={14} /> Gamer</span>
              {profile.roblox_user_id && <span className="chip chip-green"><BadgeCheck size={14} /> Roblox verified</span>}
            </div>
            {mochyPresence && (
              <section className="mochy-rich-card" aria-label="Mochy Music rich presence">
                {mochyPresence.artwork_url && (
                  <div className="mochy-rich-backdrop" style={{ backgroundImage: `url("${mochyPresence.artwork_url}")` }} />
                )}
                <div className="mochy-rich-content">
                  <div className="mochy-rich-topline">
                    <span className="mochy-rich-source"><Music2 size={13} /> MOCHY MUSIC</span>
                    <span className={mochyPresence.playback_state === "playing" ? "mochy-rich-live is-playing" : "mochy-rich-live"}>
                      <i /> {mochyPresence.playback_state === "playing" ? "LISTENING NOW" : mochyPresence.playback_state.toUpperCase()}
                    </span>
                  </div>
                  <div className="mochy-rich-track">
                    <div className="mochy-rich-artwork">
                      {mochyPresence.artwork_url
                        ? <img src={mochyPresence.artwork_url} alt={`Album artwork for ${mochyPresence.track_title}`} loading="lazy" referrerPolicy="no-referrer" />
                        : <Music2 size={30} />}
                    </div>
                    <div className="mochy-rich-copy">
                      <strong>{mochyPresence.track_title}</strong>
                      <span>{mochyPresence.artist || "Unknown artist"}</span>
                      {mochyPresence.album && <small>{mochyPresence.album}</small>}
                    </div>
                  </div>
                  <div className="mochy-rich-progress" aria-label="Track progress">
                    <div className="mochy-rich-progress-track"><span style={{ width: `${mochyProgress}%` }} /></div>
                    <div className="mochy-rich-times">
                      <span>{formatMochyTime(mochyPositionMs)}</span>
                      <span>{mochyDurationMs > 0 ? formatMochyTime(mochyDurationMs) : "--:--"}</span>
                    </div>
                  </div>
                  <div className="mochy-rich-lyrics">
                    <div className="mochy-rich-lyrics-heading">
                      <span>LYRICS</span>
                      <small>{mochyLyricsSynced ? "SYNCED" : mochyLyrics.length ? "FROM LRCLIB" : "MOCHY TRACK"}</small>
                    </div>
                    {mochyLyricsLoading ? (
                      <p className="mochy-rich-lyrics-empty">Finding matching lyrics…</p>
                    ) : visibleMochyLyrics.length > 0 ? (
                      <div className="mochy-rich-lyric-lines">
                        {visibleMochyLyrics.map((line, index) => {
                          const absoluteIndex = mochyLyricsSynced
                            ? Math.max(0, activeMochyLyricIndex - 1) + index
                            : index;
                          return (
                            <p key={`${absoluteIndex}-${line.text}`} className={mochyLyricsSynced && absoluteIndex === activeMochyLyricIndex ? "active" : ""}>
                              {line.text}
                            </p>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mochy-rich-lyrics-empty">Synced lyrics aren't available for this track yet.</p>
                    )}
                    <small className="mochy-rich-lyrics-credit">Lyrics matched through LRCLIB</small>
                  </div>
                </div>
              </section>
            )}
            {sharedActivities.length > 0 && (
              <section className="activity-rich-list" aria-label="Current game and app activity">
                <div className="activity-rich-heading">
                  <div>
                    <span>RICH PRESENCE</span>
                    <h2>Currently active</h2>
                  </div>
                  <span className="activity-rich-live"><i /> LIVE</span>
                </div>
                <div className="activity-rich-grid">
                  {sharedActivities.map((activity) => {
                    const sourceLabel = activity.sourceKey === "android-usage"
                      ? "ANDROID ACTIVITY"
                      : activity.sourceKey === "game-sdk"
                        ? "CONNECTED INTEGRATION"
                        : activity.sourceKey === "manual"
                          ? "CUSTOM STATUS"
                          : "ACTIVITY";
                    const typeLabel = activity.activityType === "game" ? "GAME"
                      : activity.activityType === "music" ? "MUSIC"
                        : activity.activityType === "app" ? "APP" : "CUSTOM";
                    return (
                      <article className="activity-rich-card" key={activity.sourceKey + ":" + activity.activityKey}>
                        <div className="activity-rich-card-top">
                          <span className="activity-rich-type">{typeLabel}</span>
                          <span className="activity-rich-source">{sourceLabel}</span>
                        </div>
                        <div className="activity-rich-card-main">
                          <span className="activity-rich-icon" aria-hidden="true">
                            {activity.activityType === "music" ? <Music2 size={21} /> : <Gamepad2 size={21} />}
                          </span>
                          <div className="activity-rich-copy">
                            <strong>{activity.appName}</strong>
                            {activity.details && <span>{activity.details}</span>}
                            {activity.state && <small>{activity.state}</small>}
                          </div>
                        </div>
                        <div className="activity-rich-card-foot">
                          <span>Started {Number.isFinite(Date.parse(activity.startedAt)) ? new Date(activity.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "recently"}</span>
                          <span>Updates live</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
            {session && !session.demo && session.user.id !== profile.id && (
              <div className="profile-contact-actions">
                <button type="button" className="btn btn-primary" onClick={() => void messagePlayer()} disabled={dmBusy}>
                  <MessageCircle size={16} />
                  {dmBusy ? "Opening conversation…" : "Message"}
                </button>
                {dmError && <span className="profile-contact-error" role="alert">{dmError}</span>}
              </div>
            )}
          </div>
        </section>

        <div className="stack public-profile-main">
          {profile.roblox_user_id && profile.roblox_username && (
            <section aria-label="Roblox account">
              <h2 className="group-title">Roblox</h2>
              <div className="group">
                <div className="roblox-linked">
                  {robloxPlayer?.avatarUrl ? (
                    <img src={robloxPlayer.avatarUrl} alt={`${profile.roblox_username}'s Roblox avatar`} loading="lazy" />
                  ) : (
                    <span className="roblox-linked-fallback">R</span>
                  )}
                  <div>
                    <b>
                      {robloxPlayer?.displayName || profile.roblox_username}
                      {robloxPlayer?.hasVerifiedBadge && <BadgeCheck size={16} className="roblox-badge" aria-label="Verified on Roblox" />}
                    </b>
                    <span>@{profile.roblox_username} · ID {profile.roblox_user_id}</span>
                  </div>
                </div>
                <a
                  className="row"
                  href={`https://www.roblox.com/users/${profile.roblox_user_id}/profile`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="row-body"><span className="row-title">View Roblox profile</span></span>
                  <ExternalLink size={16} className="row-chevron" />
                </a>
              </div>

              {robloxPlayer && (
                <div className="stat-grid">
                  {([
                    ["Friends", robloxPlayer.friendsCount],
                    ["Followers", robloxPlayer.followersCount],
                    ["Following", robloxPlayer.followingCount],
                  ] as const).map(([label, value]) => (
                    <div className="stat" key={label}>
                      <strong>{typeof value === "number" ? value.toLocaleString() : "–"}</strong>
                      <span>{label}</span>
                    </div>
                  ))}
                  {robloxPlayer.created && (
                    <div className="stat">
                      <strong className="stat-date">{new Date(robloxPlayer.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</strong>
                      <span>Joined Roblox</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {profile.roblox_user_id && <RobloxActivityCard activity={robloxPresence} updatedAt={robloxPresenceUpdatedAt} />}
          {profile.roblox_user_id && (
            <section aria-label="Verified alternative Roblox accounts">
              <h2 className="group-title">Alternative Roblox accounts</h2>
              <div className="group">
                {robloxAltAccounts.map((account) => {
                  const activity = robloxAltPresence[account.roblox_user_id] ?? null;
                  const status = activity?.status ?? "unavailable";
                  const statusLabel = status === "in_game"
                    ? "Playing " + (activity?.gameName || activity?.lastLocation || "a Roblox experience")
                    : status === "in_studio"
                      ? "Creating in Roblox Studio"
                      : status === "online"
                        ? "Online on Roblox"
                        : status === "offline"
                          ? "Offline"
                          : "Checking presence…";
                  const tone = status === "in_game" || status === "online" ? "on" : status === "in_studio" ? "studio" : "off";
                  return (
                    <button
                      type="button"
                      className="row has-tile roblox-alt-row"
                      key={account.id}
                      onClick={() => setSelectedAltAccount(account)}
                      aria-label={`Open @${account.roblox_username}'s Roblox account details`}
                    >
                      <span className="tile tile-green"><Gamepad2 size={17} /></span>
                      <span className="row-body">
                        <span className="row-title">@{account.roblox_username}</span>
                        <span className="row-sub">{statusLabel}</span>
                      </span>
                      <span className={`status-dot ${tone}`} aria-label={statusLabel} />
                      <ChevronRight size={16} className="row-chevron" />
                    </button>
                  );
                })}
                {robloxAltAccounts.length === 0 && <p className="group-footer">No verified alternative accounts have been added yet.</p>}
              </div>
              <p className="group-footer">Only verified alternative accounts are listed. Presence checks about every 20 seconds while this profile is open. Tap an account to see its public stats and live activity.</p>
            </section>
          )}

          {profile.roblox_user_id && <LastGameCard lastGame={showcase.showcase?.lastGame ?? null} />}

          {profile.roblox_user_id && <RobloxBadgesRow showcase={showcase.showcase} waiting={showcaseWaiting} />}

          {profile.roblox_user_id && (
            <GameBadgesRow
              showcase={showcase.showcase}
              waiting={showcaseWaiting}
              badges={showcase.gameBadges}
              badgeScan={showcase.badgeScan}
              scanningBadges={showcase.scanningBadges}
              canScanBadges={showcase.canScanBadges}
              badgeScanError={showcase.badgeScanError}
              onScanBadges={showcase.scanBadges}
            />
          )}

          <section aria-labelledby="public-achievements-title">
            <h2 className="section-title achievement-count" id="public-achievements-title">
              Unlocked achievements <span>{achievements.length}</span>
            </h2>

            {achievements.length === 0 ? (
              <div className="empty">
                <span className="tile tile-xl tile-orange"><Trophy size={26} /></span>
                <b>No achievements yet</b>
                <span>This player hasn't unlocked any achievements yet.</span>
              </div>
            ) : (
              <div className="achievement-grid achievement-grid-compact">
                {achievements.map((item, index) => (
                  <article
                    className="achievement-card is-unlocked"
                    data-rarity={item.rarity.toLowerCase()}
                    key={item.id}
                    style={{ "--i": Math.min(index, 12) } as React.CSSProperties}
                  >
                    <div className="achievement-card-top">
                      <div className="achievement-art"><AchievementIcon icon={item.icon} /></div>
                      <span className={`chip achievement-rarity rarity-${item.rarity.toLowerCase()}`}>{item.rarity}</span>
                    </div>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="achievement-card-bottom">
                      <span>Unlocked</span>
                      <Award size={16} className="achievement-state-on" />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      {selectedAltAccount && (
        <RobloxAltAccountSheet
          key={selectedAltAccount.id}
          account={selectedAltAccount}
          activity={robloxAltPresence[selectedAltAccount.roblox_user_id] ?? null}
          onClose={() => setSelectedAltAccount(null)}
        />
      )}
    </PublicFrame>
  );
}
