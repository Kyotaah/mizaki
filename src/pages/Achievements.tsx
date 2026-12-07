
import { useEffect, useMemo, useState } from "react";
import { Award, LockKeyhole, Search, Trophy } from "lucide-react";
import { supabase } from "../lib/supabase";
import { PageHeader } from "../components/PageHeader";
import { AchievementIcon } from "../components/Glyph";
import { RozakiCoin } from "../components/decorations";
import { achievementReward, formatRozaki } from "../lib/rozaki";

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

const RING_RADIUS = 26;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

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

  // Start the ring empty, then let it fill in once the page is on screen.
  const [ringReady, setRingReady] = useState(false);
  useEffect(() => {
    if (loading) return;
    const frame = window.requestAnimationFrame(() => setRingReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [loading]);

  if (loading) {
    return (
      <div className="achievements-page">
        <PageHeader title="Achievements" subtitle="Loading your collection…" />
        <div className="skeleton skeleton-card" aria-busy="true" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="achievements-page">
        <PageHeader title="Achievements" />
        <div className="banner banner-error" role="alert">
          <div>
            <b>Couldn't load achievements</b>
            <p className="pre-line">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="achievements-page">
      <PageHeader title="Achievements" subtitle="Every milestone tells a story. Start collecting yours." />

      <section className="achievement-summary" aria-label="Your collection">
        <div className="ring-wrap">
          <svg className="ring" style={{ "--size": "72px" } as React.CSSProperties} viewBox="0 0 64 64" aria-hidden="true">
            <circle className="ring-track" cx="32" cy="32" r={RING_RADIUS} />
            <circle
              className="ring-value"
              cx="32"
              cy="32"
              r={RING_RADIUS}
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={ringReady ? RING_LENGTH * (1 - percentage / 100) : RING_LENGTH}
            />
          </svg>
          <Trophy size={22} className="ring-icon" aria-hidden="true" />
        </div>
        <div className="achievement-summary-copy">
          <strong>
            {earned} <small>of {achievements.length}</small>
          </strong>
          <span>achievements unlocked</span>
        </div>
        <b className="achievement-percent" aria-label={`${percentage} percent complete`}>{percentage}%</b>
      </section>

      <div className="achievement-toolbar">
        <label className="field achievement-search">
          <Search size={17} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search achievements"
            aria-label="Search achievements"
          />
        </label>
        <div className="segmented achievement-filter" style={{ "--n": 2, "--i": showUnlocked ? 1 : 0 } as React.CSSProperties}>
          <button type="button" aria-pressed={!showUnlocked} onClick={() => setShowUnlocked(false)}>All</button>
          <button type="button" aria-pressed={showUnlocked} onClick={() => setShowUnlocked(true)}>Unlocked</button>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Category">
        {categories.map((item) => (
          <button
            key={item}
            type="button"
            className="chip"
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <h2 className="section-title achievement-count">
        {category === "All" ? "All achievements" : category}
        <span>{filtered.length}</span>
      </h2>

      <div className="achievement-grid">
        {filtered.map((item, index) => (
          <article
            className={`achievement-card ${item.unlocked ? "is-unlocked" : ""}`}
            data-rarity={item.rarity.toLowerCase()}
            key={item.id}
            style={{ "--i": Math.min(index, 12) } as React.CSSProperties}
          >
            <div className="achievement-card-top">
              <div className="achievement-art"><AchievementIcon icon={item.icon} /></div>
              <span className="achievement-tags">
                <span className="chip chip-coin achievement-reward" title="Rozaki you earn when you unlock this">
                  <RozakiCoin size={14} />
                  {formatRozaki(achievementReward(item.rarity))}
                </span>
                <span className={`chip achievement-rarity rarity-${item.rarity.toLowerCase()}`}>{item.rarity}</span>
              </span>
            </div>

            <h3>{item.name}</h3>
            <p>{item.description}</p>

            <div className="achievement-card-bottom">
              <span>
                {item.unlocked
                  ? "Unlocked"
                  : item.progressTracked
                    ? `${item.progress.toLocaleString()} of ${item.goal.toLocaleString()}`
                    : item.requirement_type === "manual"
                      ? "Awarded by staff"
                      : "Complete the requirement"}
              </span>
              {item.unlocked ? <Award size={16} className="achievement-state-on" /> : <LockKeyhole size={15} />}
            </div>

            {!item.unlocked && item.progressTracked && (
              <div className="progress achievement-progress" role="progressbar" aria-valuemin={0} aria-valuemax={item.goal} aria-valuenow={Math.min(item.progress, item.goal)}>
                <i style={{ width: `${Math.min(100, (item.progress / item.goal) * 100)}%` }} />
              </div>
            )}
          </article>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="empty">
          <span className="tile tile-xl tile-orange"><Search size={26} /></span>
          <b>No achievements found</b>
          <span>Try a different search or category.</span>
        </div>
      )}
    </div>
  );
}
