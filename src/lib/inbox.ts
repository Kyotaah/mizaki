/** Small, dependency-free helpers for the inbox: badge text, times and day groups. */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** "3", or "99+" when the count is capped. Empty for zero so callers can skip rendering. */
export function badgeLabel(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  return count > 99 ? "99+" : String(Math.floor(count));
}

/** Screen reader wording for a count: "3 unread messages". */
export function unreadSpeech(count: number, noun = "unread message"): string {
  const n = Math.max(0, Math.floor(count));
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** The browser tab title, with the waiting count in front when there is one. */
export function tabTitle(base: string, count: number): string {
  const label = badgeLabel(count);
  return label ? `(${label}) ${base}` : base;
}

function startOfDay(time: number): number {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days between two moments in the viewer's own time zone. */
export function calendarDaysBetween(from: number, to: number): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY);
}

/**
 * The short time beside a conversation: "Now", "5m", a clock time today, "Yesterday",
 * a weekday this week, or a date after that.
 */
export function threadTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const age = now - time;
  if (age < MINUTE) return "Now";
  if (age < 60 * MINUTE) return `${Math.floor(age / MINUTE)}m`;
  const days = calendarDaysBetween(time, now);
  if (days <= 0) return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(time);
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(time);
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(time);
}

/** The divider text inside a conversation: "Today", "Yesterday", "Monday" or "Dec 3". */
export function dayLabel(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const days = calendarDaysBetween(time, now);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(time);
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(undefined, sameYear
    ? { month: "short", day: "numeric" }
    : { month: "short", day: "numeric", year: "numeric" }).format(time);
}

/** True when two timestamps fall on different calendar days for the viewer. */
export function startsNewDay(previousIso: string | null, iso: string): boolean {
  if (previousIso === null) return true;
  const a = Date.parse(previousIso);
  const b = Date.parse(iso);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return calendarDaysBetween(a, b) !== 0;
}

/** What a conversation row shows under the name: "You: hey" for your own last message. */
export function threadPreview(
  latest: { author_id: string; content: string } | null,
  me: string
): string {
  if (!latest) return "Start a conversation";
  const text = latest.content.replace(/\s+/g, " ").trim();
  return latest.author_id === me ? `You: ${text}` : text;
}

/** Totals the per-conversation counts the database returns, ignoring junk rows. */
export function sumUnread(rows: ReadonlyArray<{ unread: number }>): number {
  let total = 0;
  for (const row of rows) {
    if (Number.isFinite(row.unread) && row.unread > 0) total += Math.floor(row.unread);
  }
  return total;
}

/** Turns the database rows into a lookup that only holds conversations with something waiting. */
export function unreadByConversation(
  rows: ReadonlyArray<{ conversation_id: string; unread: number }>
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const row of rows) {
    if (Number.isFinite(row.unread) && row.unread > 0) result[row.conversation_id] = Math.floor(row.unread);
  }
  return result;
}
