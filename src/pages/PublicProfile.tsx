
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Award, Gamepad2, ShieldCheck, Trophy } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { MizakiProfile } from "../lib/profile";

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
  const [profile, setProfile] = useState<MizakiProfile | null>(null);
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
          .select("id, username, display_name, bio, avatar_url, banner_url")
          .ilike("username", username)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!data) throw new Error("Player not found.");

        const publicProfile = data as MizakiProfile;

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
