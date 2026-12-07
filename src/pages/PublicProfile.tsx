
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Award, BadgeCheck, ExternalLink, Gamepad2, MessageCircle, ShieldCheck, Trophy, UserRoundX } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { supabase } from "../lib/supabase";
import type { MizakiProfile } from "../lib/profile";
import { RobloxActivityCard, type RobloxActivity } from "../components/RobloxActivityCard";
import { AchievementIcon } from "../components/Glyph";
import { DecoratedAvatar, ProfileAura, profileTone } from "../components/decorations";
import { loadDecorationFor } from "../lib/rozaki";
import { friendlyError, startDirectMessage } from "../lib/chat";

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
  const [achievements, setAchievements] = useState<PublicAchievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [decoration, setDecoration] = useState<string | null>(null);
  const [dmBusy, setDmBusy] = useState(false);
  const [dmError, setDmError] = useState("");

  const profileId = profile?.id;
  useEffect(() => {
    if (!profileId) return;
    let current = true;
    loadDecorationFor(profileId).then((id) => current && setDecoration(id));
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
          .select("id, username, display_name, bio, avatar_url, banner_url, roblox_user_id, roblox_username, roblox_verified_at")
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
        <section className={`profile-preview-card ${decoration ? "has-deco" : ""}`} style={profileTone(decoration)} aria-label={`${profile.display_name}'s profile`}>
          <div
            className="profile-cover"
            style={profile.banner_url ? { backgroundImage: `url("${profile.banner_url}")` } : undefined}
          >
            <ProfileAura decoration={decoration} />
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
    </PublicFrame>
  );
}
