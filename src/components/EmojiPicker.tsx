import { useMemo, useState } from "react";
import { Search, Smile } from "lucide-react";
import { Sheet } from "./Sheet";
import "./EmojiPicker.css";

type EmojiCategory = "Smileys" | "People" | "Animals" | "Food" | "Activities" | "Travel" | "Objects" | "Symbols";
type EmojiOption = { emoji: string; name: string; category: EmojiCategory; keywords: string };

const emojiOptions: EmojiOption[] = [
  { emoji: "😀", name: "grinning face", category: "Smileys", keywords: "happy smile joy" },
  { emoji: "😃", name: "big smile", category: "Smileys", keywords: "happy joy" },
  { emoji: "😄", name: "smiling eyes", category: "Smileys", keywords: "happy laugh" },
  { emoji: "😁", name: "beaming face", category: "Smileys", keywords: "grin happy" },
  { emoji: "😆", name: "laughing", category: "Smileys", keywords: "lol funny" },
  { emoji: "😅", name: "sweat smile", category: "Smileys", keywords: "relief awkward" },
  { emoji: "😂", name: "joy", category: "Smileys", keywords: "laugh tears funny lol" },
  { emoji: "🤣", name: "rolling laugh", category: "Smileys", keywords: "rofl funny" },
  { emoji: "🙂", name: "slight smile", category: "Smileys", keywords: "okay" },
  { emoji: "🙃", name: "upside down", category: "Smileys", keywords: "silly sarcasm" },
  { emoji: "😉", name: "wink", category: "Smileys", keywords: "flirt playful" },
  { emoji: "😊", name: "blush", category: "Smileys", keywords: "shy smile" },
  { emoji: "🥰", name: "hearts face", category: "Smileys", keywords: "love cute" },
  { emoji: "😍", name: "heart eyes", category: "Smileys", keywords: "love crush" },
  { emoji: "🤩", name: "star struck", category: "Smileys", keywords: "amazing wow" },
  { emoji: "😎", name: "sunglasses", category: "Smileys", keywords: "cool" },
  { emoji: "😭", name: "loudly crying", category: "Smileys", keywords: "sad tears funny" },
  { emoji: "😢", name: "crying", category: "Smileys", keywords: "sad tear" },
  { emoji: "😤", name: "triumph", category: "Smileys", keywords: "angry frustrated" },
  { emoji: "😡", name: "angry", category: "Smileys", keywords: "mad rage" },
  { emoji: "🤔", name: "thinking", category: "Smileys", keywords: "hmm question" },
  { emoji: "🫡", name: "salute", category: "Smileys", keywords: "respect yes" },
  { emoji: "🥳", name: "party face", category: "Smileys", keywords: "celebrate birthday" },
  { emoji: "🤯", name: "mind blown", category: "Smileys", keywords: "shocked wow" },
  { emoji: "😴", name: "sleeping", category: "Smileys", keywords: "tired sleepy" },
  { emoji: "👀", name: "eyes", category: "People", keywords: "watch look see" },
  { emoji: "👍", name: "thumbs up", category: "People", keywords: "like yes agree" },
  { emoji: "👎", name: "thumbs down", category: "People", keywords: "dislike no" },
  { emoji: "👏", name: "clapping hands", category: "People", keywords: "applause bravo" },
  { emoji: "🙌", name: "raised hands", category: "People", keywords: "celebrate praise" },
  { emoji: "🙏", name: "folded hands", category: "People", keywords: "please thanks pray" },
  { emoji: "💪", name: "flexed biceps", category: "People", keywords: "strong strength" },
  { emoji: "🤝", name: "handshake", category: "People", keywords: "deal agreement" },
  { emoji: "👋", name: "waving hand", category: "People", keywords: "hello goodbye" },
  { emoji: "🤟", name: "love you gesture", category: "People", keywords: "love sign" },
  { emoji: "🫶", name: "heart hands", category: "People", keywords: "love thanks" },
  { emoji: "🐱", name: "cat", category: "Animals", keywords: "pet kitten" },
  { emoji: "🐶", name: "dog", category: "Animals", keywords: "pet puppy" },
  { emoji: "🦊", name: "fox", category: "Animals", keywords: "animal" },
  { emoji: "🐸", name: "frog", category: "Animals", keywords: "animal" },
  { emoji: "🐼", name: "panda", category: "Animals", keywords: "animal bear" },
  { emoji: "🐧", name: "penguin", category: "Animals", keywords: "bird" },
  { emoji: "🦄", name: "unicorn", category: "Animals", keywords: "magic fantasy" },
  { emoji: "🐙", name: "octopus", category: "Animals", keywords: "sea ocean" },
  { emoji: "🦋", name: "butterfly", category: "Animals", keywords: "bug insect" },
  { emoji: "🍕", name: "pizza", category: "Food", keywords: "food slice" },
  { emoji: "🍔", name: "burger", category: "Food", keywords: "hamburger food" },
  { emoji: "🍟", name: "fries", category: "Food", keywords: "fast food" },
  { emoji: "🍩", name: "doughnut", category: "Food", keywords: "donut sweet dessert" },
  { emoji: "🍪", name: "cookie", category: "Food", keywords: "sweet dessert" },
  { emoji: "☕", name: "coffee", category: "Food", keywords: "drink cafe" },
  { emoji: "🍉", name: "watermelon", category: "Food", keywords: "fruit" },
  { emoji: "🍓", name: "strawberry", category: "Food", keywords: "fruit berry" },
  { emoji: "🥑", name: "avocado", category: "Food", keywords: "fruit" },
  { emoji: "🍜", name: "steaming bowl", category: "Food", keywords: "noodles ramen" },
  { emoji: "🎮", name: "video game", category: "Activities", keywords: "gaming controller" },
  { emoji: "🏆", name: "trophy", category: "Activities", keywords: "winner award" },
  { emoji: "⚽", name: "soccer ball", category: "Activities", keywords: "football sport" },
  { emoji: "🎵", name: "music note", category: "Activities", keywords: "song music" },
  { emoji: "🎧", name: "headphones", category: "Activities", keywords: "music audio" },
  { emoji: "🎯", name: "bullseye", category: "Activities", keywords: "target goal" },
  { emoji: "🎲", name: "game die", category: "Activities", keywords: "dice game" },
  { emoji: "🚀", name: "rocket", category: "Travel", keywords: "space launch" },
  { emoji: "✈️", name: "airplane", category: "Travel", keywords: "flight travel" },
  { emoji: "🚗", name: "car", category: "Travel", keywords: "vehicle drive" },
  { emoji: "🌈", name: "rainbow", category: "Travel", keywords: "weather colors" },
  { emoji: "🌙", name: "crescent moon", category: "Travel", keywords: "night sky" },
  { emoji: "☀️", name: "sun", category: "Travel", keywords: "sunny weather" },
  { emoji: "💻", name: "laptop", category: "Objects", keywords: "computer pc" },
  { emoji: "📱", name: "mobile phone", category: "Objects", keywords: "smartphone device" },
  { emoji: "⌨️", name: "keyboard", category: "Objects", keywords: "computer typing" },
  { emoji: "💡", name: "light bulb", category: "Objects", keywords: "idea" },
  { emoji: "📷", name: "camera", category: "Objects", keywords: "photo picture" },
  { emoji: "🎁", name: "wrapped gift", category: "Objects", keywords: "present birthday" },
  { emoji: "🔔", name: "bell", category: "Objects", keywords: "notification" },
  { emoji: "❤️", name: "red heart", category: "Symbols", keywords: "love like" },
  { emoji: "🧡", name: "orange heart", category: "Symbols", keywords: "love" },
  { emoji: "💛", name: "yellow heart", category: "Symbols", keywords: "love" },
  { emoji: "💚", name: "green heart", category: "Symbols", keywords: "love" },
  { emoji: "💙", name: "blue heart", category: "Symbols", keywords: "love" },
  { emoji: "💜", name: "purple heart", category: "Symbols", keywords: "love" },
  { emoji: "🖤", name: "black heart", category: "Symbols", keywords: "love" },
  { emoji: "🤍", name: "white heart", category: "Symbols", keywords: "love" },
  { emoji: "💔", name: "broken heart", category: "Symbols", keywords: "sad love" },
  { emoji: "💕", name: "two hearts", category: "Symbols", keywords: "love affection" },
  { emoji: "💯", name: "hundred points", category: "Symbols", keywords: "perfect score" },
  { emoji: "🔥", name: "fire", category: "Symbols", keywords: "hot lit" },
  { emoji: "✨", name: "sparkles", category: "Symbols", keywords: "shine magic" },
  { emoji: "⭐", name: "star", category: "Symbols", keywords: "favorite rating" },
  { emoji: "🌟", name: "glowing star", category: "Symbols", keywords: "shine" },
  { emoji: "🎉", name: "party popper", category: "Symbols", keywords: "celebrate" },
  { emoji: "💀", name: "skull", category: "Symbols", keywords: "dead funny" },
];

const categories = ["All", "Smileys", "People", "Animals", "Food", "Activities", "Travel", "Objects", "Symbols"] as const;

type Props = { onClose: () => void; onSelect: (emoji: string) => void };

export function EmojiPicker({ onClose, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [closing, setClosing] = useState(false);

  const filtered = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return emojiOptions.filter((item) => {
      const inCategory = category === "All" || item.category === category;
      const matchesSearch = !search || item.emoji.includes(search)
        || item.name.includes(search) || item.keywords.includes(search);
      return inCategory && matchesSearch;
    });
  }, [category, query]);

  function chooseEmoji(emoji: string) {
    if (closing) return;
    onSelect(emoji);
    setClosing(true);
    window.setTimeout(onClose, 180);
  }

  return (
    <Sheet title="Add a reaction" onClose={onClose} className={`emoji-picker-sheet ${closing ? "is-selecting" : ""}`}>
      <div className="emoji-picker">
        <label className="emoji-picker-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Search emoji" aria-label="Search emoji" autoComplete="off" />
        </label>
        <div className="emoji-picker-categories" role="group" aria-label="Emoji categories">
          {categories.map((item) => (
            <button type="button" key={item} className={category === item ? "selected" : ""}
              aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>
        <div className="emoji-picker-grid" role="group" aria-label="Emoji results">
          {filtered.length > 0 ? filtered.map((item) => (
            <button type="button" key={item.emoji} className="emoji-picker-option"
              onClick={() => chooseEmoji(item.emoji)} title={item.name} aria-label={item.name}>{item.emoji}</button>
          )) : (
            <div className="emoji-picker-empty"><Smile size={24} /><span>No emoji found</span><small>Try another search or category.</small></div>
          )}
        </div>
        <p className="emoji-picker-count">{filtered.length} emoji{filtered.length === 1 ? "" : "s"}</p>
      </div>
    </Sheet>
  );
}
