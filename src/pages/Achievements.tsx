
import { useMemo, useState } from "react";
import { Award, LockKeyhole, Search, Sparkles, Trophy } from "lucide-react";

const achievements = [
  { id: 1, name: "First Steps", description: "Welcome to the MIZAKI community.", category: "Community", rarity: "Common", icon: "🌱", progress: 1, goal: 1, unlocked: true },
  { id: 2, name: "Getting Started", description: "Complete your MIZAKI profile.", category: "Profile", rarity: "Common", icon: "👤", progress: 0, goal: 1, unlocked: false },
  { id: 3, name: "Roblox Explorer", description: "Connect your Roblox account.", category: "Roblox", rarity: "Common", icon: "🎮", progress: 1, goal: 1, unlocked: true },
  { id: 4, name: "Badge Collector", description: "Earn 100 Roblox badges.", category: "Roblox", rarity: "Rare", icon: "🏅", progress: 0, goal: 100, unlocked: false },
  { id: 5, name: "Dedicated Collector", description: "Earn 500 Roblox badges.", category: "Roblox", rarity: "Epic", icon: "💎", progress: 0, goal: 500, unlocked: false },
  { id: 6, name: "Legendary Collector", description: "Earn 1,000 Roblox badges.", category: "Roblox", rarity: "Legendary", icon: "👑", progress: 0, goal: 1000, unlocked: false },
  { id: 7, name: "Social Butterfly", description: "Send your first community message.", category: "Chat", rarity: "Common", icon: "💬", progress: 0, goal: 1, unlocked: false },
  { id: 8, name: "Season One", description: "Participate in a special MIZAKI event.", category: "Special", rarity: "Limited", icon: "✨", progress: 0, goal: 1, unlocked: false },
];

const categories = ["All", "Roblox", "Community", "Profile", "Chat", "Special"];

export function Achievements() {
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [showUnlocked, setShowUnlocked] = useState(false);

  const filtered = useMemo(() => achievements.filter((item) => {
    const matchesCategory = category === "All" || item.category === category;
    const matchesSearch = `${item.name} ${item.description}`.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch && (!showUnlocked || item.unlocked);
  }), [category, search, showUnlocked]);

  const earned = achievements.filter((item) => item.unlocked).length;

  return (
    <div className="inner-page achievements-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MIZAKI REWARDS</div>
          <h1>Achievements</h1>
          <p>Every milestone tells a story. Start collecting yours.</p>
        </div>
        <div className="profile-shield"><Trophy size={21} /></div>
      </div>

      <section className="achievement-summary">
        <div className="achievement-summary-icon"><Award size={25} /></div>
        <div className="achievement-summary-copy">
          <span>YOUR COLLECTION</span>
          <strong>{earned} <small>/ {achievements.length}</small></strong>
          <p>Achievements unlocked</p>
        </div>
        <div className="achievement-summary-progress">
          <div><span>Collection progress</span><b>{Math.round(earned / achievements.length * 100)}%</b></div>
          <div className="achievement-progress-track">
            <i style={{ width: `${earned / achievements.length * 100}%` }} />
          </div>
        </div>
      </section>

      <div className="achievement-toolbar">
        <div className="achievement-search">
          <Search size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search achievements..." />
        </div>
        <button className={`achievement-toggle ${showUnlocked ? "selected" : ""}`} onClick={() => setShowUnlocked(!showUnlocked)}>
          {showUnlocked ? "Showing unlocked" : "Show unlocked only"}
        </button>
      </div>

      <div className="achievement-categories">
        {categories.map((item) => (
          <button key={item} onClick={() => setCategory(item)} className={category === item ? "selected" : ""}>{item}</button>
        ))}
      </div>

      <div className="achievement-section-heading">
        <div><Sparkles size={15} /><strong>{category === "All" ? "All achievements" : category}</strong></div>
        <span>{filtered.length} FOUND</span>
      </div>

      <div className="achievement-grid">
        {filtered.map((item) => (
          <article className={`achievement-card ${item.unlocked ? "is-unlocked" : ""}`} key={item.id}>
            <div className="achievement-card-top">
              <div className="achievement-art">{item.icon}</div>
              <span className={`achievement-rarity rarity-${item.rarity.toLowerCase()}`}>{item.rarity}</span>
            </div>
            <h3>{item.name}</h3>
            <p>{item.description}</p>
            <div className="achievement-card-bottom">
              <span>{item.unlocked ? "UNLOCKED" : `${item.progress.toLocaleString()} / ${item.goal.toLocaleString()}`}</span>
              {item.unlocked ? <Award size={15} /> : <LockKeyhole size={14} />}
            </div>
            {!item.unlocked && (
              <div className="achievement-progress-track small">
                <i style={{ width: `${Math.min(100, item.progress / item.goal * 100)}%` }} />
              </div>
            )}
          </article>
        ))}
        {filtered.length === 0 && <div className="achievement-empty">No achievements found. Try another search.</div>}
      </div>
      <p className="achievement-disclaimer">This is the initial achievements preview. Live progress, automatic awards, and your full collection will be connected in the next development phase.</p>
    </div>
  );
}
