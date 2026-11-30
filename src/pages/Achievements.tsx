
import { useEffect, useMemo, useState } from "react";
import { Award, LockKeyhole, Search, Sparkles, Trophy } from "lucide-react";
import { supabase } from "../lib/supabase";

type Achievement = {
  id: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  requirement_type: string;
  requirement_value: { count?: number };
};

type SecretAchievement = {
  id: string;
  name: string;
  description: string;
  category: string;
  rarity: string;
  icon: string;
  unlocked_at: string | null;
};

type AchievementCard = Achievement & {
  progress: number;
  goal: number;
  progressTracked: boolean;
  unlocked: boolean;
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

export function Achievements() {
  const [achievements, setAchievements] = useState<AchievementCard[]>([]);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [showUnlocked, setShowUnlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadAchievements() {
      if (!supabase) {
        setError("Supabase is not configured.");
        setLoading(false);
        return;
      }

      try {
        const { data: authData, error: authError } =
          await supabase.auth.getUser();

        if (authError) throw authError;
        if (!authData.user) throw new Error("Please sign in first.");

        const userId = authData.user.id;

        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!sessionData.session) {
          throw new Error("Please sign in again.");
        }

        const checkResponse = await fetch("/api/achievements/check", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
        });

        if (!checkResponse.ok) {
          const result = await checkResponse.json() as {
            error?: string;
            details?: string;
          };
          const message = result.error || "Achievement check failed.";
          throw new Error(
            result.details ? `${message}\nDetails: ${result.details}` : message
          );
        }

        const [definitions, unlocked, progress, secretsResponse] =
          await Promise.all([
            supabase
              .from("achievement_definitions")
              .select(
                "id, name, description, category, rarity, icon, requirement_type, requirement_value"
              )
              .eq("is_active", true)
              .order("sort_order"),

            supabase
              .from("user_achievements")
              .select("achievement_id")
              .eq("user_id", userId),

            supabase
              .from("achievement_progress")
              .select("achievement_id, current_value")
              .eq("user_id", userId),

            fetch(
              `/api/achievements/earned-secrets?user_id=${encodeURIComponent(userId)}`
            ),
          ]);

        if (definitions.error) throw definitions.error;
        if (unlocked.error) throw unlocked.error;
        if (progress.error) throw progress.error;

        if (!secretsResponse.ok) {
          throw new Error("Could not load your earned secret achievements.");
        }

        const secretsResult = await secretsResponse.json() as {
          success: boolean;
          achievements: SecretAchievement[];
          error?: string;
        };

        if (!secretsResult.success) {
          throw new Error(
            secretsResult.error || "Could not load secret achievements."
          );
        }

        const unlockedIds = new Set(
          (unlocked.data || []).map((item) => item.achievement_id)
        );

        const progressMap = new Map(
          (progress.data || []).map((item) => [
            item.achievement_id,
            Number(item.current_value),
          ])
        );

        const regularCards: AchievementCard[] = (
          definitions.data || []
        ).map((item) => {
          const goal = Math.max(
            1,
            Number(item.requirement_value?.count ?? 1)
          );

          return {
            ...item,
            progress: progressMap.get(item.id) || 0,
            goal,
            progressTracked: [
              "roblox_badge_count",
              "profile_complete",
              "roblox_linked",
            ].includes(item.requirement_type),
            unlocked: unlockedIds.has(item.id),
          };
        });

        const regularIds = new Set(regularCards.map((item) => item.id));

        const secretCards: AchievementCard[] =
          secretsResult.achievements
            .filter((item) => !regularIds.has(item.id))
            .map((item) => ({
              ...item,
              requirement_type: "manual",
              requirement_value: {},
              progress: 1,
              goal: 1,
              progressTracked: false,
              unlocked: true,
            }));

        setAchievements([...regularCards, ...secretCards]);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Couldn't load achievements."
        );
      } finally {
        setLoading(false);
      }
    }

    loadAchievements();
  }, []);

  const categories = [
    "All",
    ...new Set(achievements.map((item) => item.category)),
  ];

  const filtered = useMemo(
    () =>
      achievements.filter((item) => {
        const matchesCategory =
          category === "All" || item.category === category;

        const matchesSearch =
          `${item.name} ${item.description}`
            .toLowerCase()
            .includes(search.toLowerCase());

        return (
          matchesCategory &&
          matchesSearch &&
          (!showUnlocked || item.unlocked)
        );
      }),
    [achievements, category, search, showUnlocked]
  );

  const earned = achievements.filter((item) => item.unlocked).length;
  const percentage = achievements.length
    ? Math.round((earned / achievements.length) * 100)
    : 0;

  if (loading) {
    return (
      <div className="inner-page achievements-page">
        <h1>Achievements</h1>
        <p>Loading your collection...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="inner-page achievements-page">
        <h1>Achievements</h1>
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div className="inner-page achievements-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MIZAKI REWARDS</div>
          <h1>Achievements</h1>
          <p>Every milestone tells a story. Start collecting yours.</p>
        </div>
        <div className="profile-shield">
          <Trophy size={21} />
        </div>
      </div>

      <section className="achievement-summary">
        <div className="achievement-summary-icon">
          <Award size={25} />
        </div>
        <div className="achievement-summary-copy">
          <span>YOUR COLLECTION</span>
          <strong>
            {earned} <small>/ {achievements.length}</small>
          </strong>
          <p>Achievements unlocked</p>
        </div>
        <div className="achievement-summary-progress">
          <div>
            <span>Collection progress</span>
            <b>{percentage}%</b>
          </div>
          <div className="achievement-progress-track">
            <i style={{ width: `${percentage}%` }} />
          </div>
        </div>
      </section>

      <div className="achievement-toolbar">
        <div className="achievement-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search achievements..."
          />
        </div>
        <button
          className={`achievement-toggle ${
            showUnlocked ? "selected" : ""
          }`}
          onClick={() => setShowUnlocked(!showUnlocked)}
        >
          {showUnlocked ? "Showing unlocked" : "Show unlocked only"}
        </button>
      </div>

      <div className="achievement-categories">
        {categories.map((item) => (
          <button
            key={item}
            onClick={() => setCategory(item)}
            className={category === item ? "selected" : ""}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="achievement-section-heading">
        <div>
          <Sparkles size={15} />
          <strong>
            {category === "All" ? "All achievements" : category}
          </strong>
        </div>
        <span>{filtered.length} FOUND</span>
      </div>

      <div className="achievement-grid">
        {filtered.map((item) => (
          <article
            className={`achievement-card ${
              item.unlocked ? "is-unlocked" : ""
            }`}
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
              <span>
                {item.unlocked
                  ? "UNLOCKED"
                  : item.progressTracked
                    ? `${item.progress.toLocaleString()} / ${item.goal.toLocaleString()}`
                    : item.requirement_type === "manual"
                      ? "AWARDED BY STAFF"
                      : "COMPLETE REQUIREMENT"}
              </span>
              {item.unlocked ? (
                <Award size={15} />
              ) : (
                <LockKeyhole size={14} />
              )}
            </div>

            {!item.unlocked && item.progressTracked && (
              <div className="achievement-progress-track small">
                <i
                  style={{
                    width: `${Math.min(
                      100,
                      (item.progress / item.goal) * 100
                    )}%`,
                  }}
                />
              </div>
            )}
          </article>
        ))}

        {filtered.length === 0 && (
          <div className="achievement-empty">
            No achievements found. Try another search.
          </div>
        )}
      </div>
    </div>
  );
}
