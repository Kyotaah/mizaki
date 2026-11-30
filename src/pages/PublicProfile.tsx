
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Award, BadgeCheck, ExternalLink, Gamepad2, ShieldCheck, Trophy } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { MizakiProfile } from "../lib/profile";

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

type RobloxPresence = {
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
};

type PublicAchievement = {
  id: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  unlocked_at: string | null;
};

function renderAchievementIcon(icon: string) {
  const value = icon.trim();
  const isImageUrl = /^https?:\/\/\S+$/i.test(value);

  if (!isImageUrl) return value;

  return (
    <img
      src={value}
      alt=""
      loading="lazy"
      style={{
        display: "block",
        width: "100%",
        height: "100%",
        objectFit: "contain",
      }}
    />
  );
}

export function PublicProfile() {
  const { username } = useParams<{ username: string }>();
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [robloxPlayer, setRobloxPlayer] = useState<RobloxPublicData | null>(null);
  const [robloxPresence, setRobloxPresence] = useState<RobloxPresence | null>(null);
  const [achievements, setAchievements] = useState<PublicAchievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
    let cancelled = false;

    async function loadRobloxPresence() {
      if (!profile?.roblox_user_id) {
        setRobloxPresence(null);
        return;
      }

      try {
        const response = await fetch(
          `/api/roblox/presence?userId=${encodeURIComponent(profile.roblox_user_id)}`,
          { cache: "no-store" }
        );
        if (!response.ok) throw new Error("Presence unavailable");
        const data = await response.json() as RobloxPresence;
        if (!cancelled) setRobloxPresence(data);
      } catch {
        if (!cancelled) {
          setRobloxPresence({
            status: "unavailable",
            lastLocation: null,
            gameName: null,
            gameUrl: null,
            gameThumbnailUrl: null,
          });
        }
      }
    }

    loadRobloxPresence();
    const refreshInterval = window.setInterval(loadRobloxPresence, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(refreshInterval);
    };
  }, [profile?.roblox_user_id]);

  if (loading) {
    return (
      <div className="inner-page">
        <p>Loading player profile...</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="inner-page">
        <h1>Player not found</h1>
        <p>{error || "This MIZAKI profile does not exist."}</p>
      </div>
    );
  }

  return (
    <div className="inner-page public-profile-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MIZAKI PLAYER PROFILE</span>
          <h1>{profile.display_name}</h1>
          <p>@{profile.username}</p>
        </div>
        <div className="profile-shield">
          <ShieldCheck size={22} />
        </div>
      </div>

      <section className="profile-preview-card">
        <div
          className="profile-cover"
          style={
            profile.banner_url
              ? {
                  backgroundImage: `url("${profile.banner_url}")`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        />

        <div className="profile-avatar">
          {profile.avatar_url ? (
            <img
              src={profile.avatar_url}
              alt={`${profile.display_name}'s avatar`}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                borderRadius: "inherit",
              }}
            />
          ) : (
            (profile.display_name || "M").slice(0, 1).toUpperCase()
          )}
        </div>

        <div className="profile-preview-body">
          <h2>{profile.display_name}</h2>
          <span className="profile-handle">@{profile.username}</span>
          <p>{profile.bio || "No bio yet."}</p>

          <div className="profile-preview-meta">
            <span>
              <ShieldCheck size={14} /> MIZAKI PLAYER
            </span>
            <span>
              <Gamepad2 size={14} /> GAMER
            </span>
          </div>
        </div>
      </section>

      {profile.roblox_user_id && profile.roblox_username && (
        <section style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", padding: 18, margin: "20px 0", border: "1px solid #3b3150", borderRadius: 16, background: "linear-gradient(120deg, rgba(111,70,151,.18), rgba(25,21,33,.95))" }}>
          {robloxPlayer?.avatarUrl ? (
            <img src={robloxPlayer.avatarUrl} alt={`${profile.roblox_username} Roblox avatar`} loading="lazy" style={{ width: 76, height: 76, borderRadius: 16, objectFit: "cover" }} />
          ) : (
            <div style={{ width: 76, height: 76, borderRadius: 16, display: "grid", placeItems: "center", background: "#30233e", color: "#d9baff", fontSize: 28, fontWeight: 800 }}>R</div>
          )}
          <div style={{ flex: "1 1 180px", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#b99ae0", fontSize: 11, fontWeight: 800, letterSpacing: 1.2 }}><ShieldCheck size={15} /> VERIFIED ROBLOX ACCOUNT</div>
            <h2 style={{ margin: "7px 0 2px", fontSize: 20 }}>{robloxPlayer?.displayName || profile.roblox_username}{robloxPlayer?.hasVerifiedBadge && <BadgeCheck size={17} style={{ display: "inline", marginLeft: 6, verticalAlign: "middle" }} />}</h2>
            <div style={{ color: "#aaa1b8", fontSize: 13 }}>@{profile.roblox_username}</div>
            <div style={{ color: "#81788d", fontSize: 11, marginTop: 5 }}>ROBLOX ID: {profile.roblox_user_id}</div>
          </div>
          <a href={`https://www.roblox.com/users/${profile.roblox_user_id}/profile`} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "11px 14px", borderRadius: 10, background: "#342044", color: "#e8d5ff", textDecoration: "none", fontWeight: 700, fontSize: 12 }}>Roblox profile <ExternalLink size={14} /></a>
          {robloxPlayer && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(115px, 1fr))", gap: 10, width: "100%", marginTop: 8 }}>
              {[
                ["FRIENDS", robloxPlayer.friendsCount],
                ["FOLLOWERS", robloxPlayer.followersCount],
                ["FOLLOWING", robloxPlayer.followingCount],
              ].map(([label, value]) => (
                <div key={String(label)} style={{ padding: "12px 14px", borderRadius: 11, background: "rgba(12,10,18,.55)", border: "1px solid rgba(180,150,210,.14)" }}>
                  <div style={{ color: "#a99bb8", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>{label}</div>
                  <div style={{ color: "#f0e8f7", fontSize: 19, fontWeight: 800, marginTop: 4 }}>{typeof value === "number" ? value.toLocaleString() : "—"}</div>
                </div>
              ))}
              {robloxPlayer.created && (
                <div style={{ padding: "12px 14px", borderRadius: 11, background: "rgba(12,10,18,.55)", border: "1px solid rgba(180,150,210,.14)" }}>
                  <div style={{ color: "#a99bb8", fontSize: 10, fontWeight: 800, letterSpacing: 1 }}>JOINED ROBLOX</div>
                  <div style={{ color: "#f0e8f7", fontSize: 14, fontWeight: 800, marginTop: 7 }}>{new Date(robloxPlayer.created).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {profile.roblox_user_id && (
        <section style={{ padding: 18, margin: "20px 0", border: "1px solid #3b3150", borderRadius: 16, background: "rgba(25,21,33,.95)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#b99ae0", fontSize: 11, fontWeight: 800, letterSpacing: 1.2, marginBottom: 12 }}>
            <Gamepad2 size={16} /> ROBLOX ACTIVITY
          </div>
          {!robloxPresence || robloxPresence.status === "unavailable" ? (
            <div style={{ color: "#aaa1b8", fontSize: 14 }}>Presence unavailable or hidden by Roblox privacy settings.</div>
          ) : robloxPresence.status === "offline" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#aaa1b8", fontSize: 14 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#777" }} /> Offline or presence not shared
            </div>
          ) : robloxPresence.status === "online" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#b9e8c5", fontSize: 14 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#55c879" }} /> Online
            </div>
          ) : robloxPresence.status === "in_studio" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#c8b5ed", fontSize: 14 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#a77be8" }} /> Creating in Roblox Studio
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", color: "#b9e8c5", fontSize: 14 }}>
              {robloxPresence.gameThumbnailUrl && (
                <img
                  src={robloxPresence.gameThumbnailUrl}
                  alt=""
                  loading="lazy"
                  style={{ width: 76, height: 76, borderRadius: 12, objectFit: "cover", border: "1px solid rgba(180,150,210,.2)" }}
                />
              )}
              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: "#55c879" }} />
                  <span>Playing {robloxPresence.gameName || robloxPresence.lastLocation || "a Roblox experience"}</span>
                </div>
                {robloxPresence.gameUrl && (
                  <a href={robloxPresence.gameUrl} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#d9baff", textDecoration: "none", fontWeight: 700 }}>
                    View game <ExternalLink size={13} />
                  </a>
                )}
                {(robloxPresence.playing !== null && robloxPresence.playing !== undefined) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, color: "#aaa1b8", fontSize: 12 }}>
                    <span>👥 {robloxPresence.playing.toLocaleString()} playing now{typeof robloxPresence.maxPlayers === "number" ? ` · ${robloxPresence.maxPlayers.toLocaleString()} max per server` : ""}</span>
                    {typeof robloxPresence.visits === "number" && <span>▶ {robloxPresence.visits.toLocaleString()} visits</span>}
                  </div>
                )}
                {(robloxPresence.creatorName || robloxPresence.genre) && (
                  <div style={{ color: "#aaa1b8", fontSize: 12 }}>
                    {robloxPresence.creatorName ? `By ${robloxPresence.creatorName}` : ""}
                    {robloxPresence.creatorName && robloxPresence.genre ? " · " : ""}
                    {robloxPresence.genre || ""}
                  </div>
                )}
                {robloxPresence.gameDescription && (
                  <p style={{ color: "#aaa1b8", fontSize: 12, lineHeight: 1.5, margin: "2px 0 0", maxWidth: 560 }}>
                    {robloxPresence.gameDescription.length > 220 ? `${robloxPresence.gameDescription.slice(0, 220).trim()}…` : robloxPresence.gameDescription}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="public-achievements-section">
        <div className="achievement-section-heading">
          <div>
            <Trophy size={17} />
            <strong>Unlocked achievements</strong>
          </div>
          <span>{achievements.length} EARNED</span>
        </div>

        {achievements.length === 0 ? (
          <div className="achievement-empty">
            This player hasn't unlocked any achievements yet.
          </div>
        ) : (
          <div className="achievement-grid">
            {achievements.map((item) => (
              <article
                className="achievement-card is-unlocked"
                key={item.id}
              >
                <div className="achievement-card-top">
                  <div className="achievement-art">
  {renderAchievementIcon(item.icon)}
</div>
                  <span
                    className={`achievement-rarity rarity-${item.rarity.toLowerCase()}`}
                  >
                    {item.rarity}
                  </span>
                </div>

                <h3>{item.name}</h3>
                <p>{item.description}</p>

                <div className="achievement-card-bottom">
                  <span>UNLOCKED</span>
                  <Award size={15} />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
