/**
 * Pure helpers for the Discord-style features: mentions, typing, status, slowmode, timeouts
 * and the audit log wording. No React and no network, so they are easy to test.
 */

// ---------------------------------------------------------------------------
// Mentions (the database uses the same pattern when it creates notifications)
// ---------------------------------------------------------------------------

export const MENTION_PATTERN = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,24})(?![A-Za-z0-9_])/g;

export type MentionPart =
  | { kind: "text"; text: string }
  | { kind: "mention"; text: string; username: string }
  | { kind: "everyone"; text: string };

/**
 * Splits text so that @name pieces can be highlighted. Only names in `known` (lower case) become
 * mentions, and @everyone is highlighted when `everyone` is true. An email address such as
 * "a@name.com" is not a mention.
 */
export function splitMentions(text: string, known: ReadonlySet<string>, everyone = true): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  const pattern = new RegExp(MENTION_PATTERN.source, "g");

  for (const match of text.matchAll(pattern)) {
    const lead = match[1] ?? "";
    const name = match[2] ?? "";
    const start = (match.index ?? 0) + lead.length;
    const lower = name.toLowerCase();
    const isEveryone = lower === "everyone" && everyone;
    if (!isEveryone && !known.has(lower)) continue;

    if (start > last) parts.push({ kind: "text", text: text.slice(last, start) });
    parts.push(isEveryone
      ? { kind: "everyone", text: `@${name}` }
      : { kind: "mention", text: `@${name}`, username: lower });
    last = start + name.length + 1;
  }

  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts.length > 0 ? parts : [{ kind: "text", text }];
}

/** True when the message pings this username (or everyone). */
export function pingsUser(text: string, username: string | null | undefined, everyone = true): boolean {
  if (!username) return false;
  const known = new Set([username.toLowerCase()]);
  return splitMentions(text, known, everyone).some((part) => part.kind !== "text");
}

export type MentionQuery = { start: number; query: string };

/** If the caret is inside an @word, says where it starts and what has been typed after the @. */
export function mentionQueryAt(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, caret);
  const match = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{0,24})$/.exec(before);
  if (!match) return null;
  const query = match[2] ?? "";
  return { start: before.length - query.length - 1, query };
}

/** Replaces the @word being typed with the chosen name and a space. */
export function applyMention(
  text: string,
  caret: number,
  start: number,
  username: string,
): { text: string; caret: number } {
  const inserted = `@${username} `;
  const next = text.slice(0, start) + inserted + text.slice(caret);
  return { text: next, caret: start + inserted.length };
}

export type Mentionable = { username: string; name: string };

/** People (and @everyone) that match what was typed after the @. Best matches first. */
export function mentionMatches(people: readonly Mentionable[], query: string, limit = 6): Mentionable[] {
  const needle = query.toLowerCase();
  const scored: { person: Mentionable; score: number }[] = [];

  for (const person of people) {
    const user = person.username.toLowerCase();
    const name = person.name.toLowerCase();
    let score = -1;
    if (needle === "") score = 3;
    else if (user.startsWith(needle)) score = 0;
    else if (name.startsWith(needle)) score = 1;
    else if (user.includes(needle) || name.includes(needle)) score = 2;
    if (score >= 0) scored.push({ person, score });
  }

  scored.sort((a, b) => a.score - b.score || a.person.name.localeCompare(b.person.name));
  return scored.slice(0, limit).map((entry) => entry.person);
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/** The name shown in a server: nickname first, then display name, then username. */
export function serverName(
  nickname: string | null | undefined,
  displayName: string | null | undefined,
  username: string | null | undefined,
): string {
  return nickname?.trim() || displayName?.trim() || username?.trim() || "Member";
}

// ---------------------------------------------------------------------------
// Typing indicators
// ---------------------------------------------------------------------------

export const TYPING_TTL_MS = 6000;
export const TYPING_SEND_EVERY_MS = 2500;

/** Keeps people who typed recently. `seen` maps user id to the time of their last keystroke. */
export function activeTypers(seen: Readonly<Record<string, number>>, now: number, ttl = TYPING_TTL_MS): string[] {
  return Object.entries(seen)
    .filter(([, at]) => now - at < ttl)
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
}

export function typingLabel(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `${names[0]} is typing`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]} are typing`;
  return "Several people are typing";
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export type Status = "online" | "idle" | "dnd" | "invisible";
export type ShownStatus = "online" | "idle" | "dnd" | "offline";

export const STATUS_OPTIONS: { id: Status; label: string; hint: string }[] = [
  { id: "online", label: "Online", hint: "Friends see you are around." },
  { id: "idle", label: "Idle", hint: "Shows you as away." },
  { id: "dnd", label: "Do not disturb", hint: "Shows a red dot so people know to wait." },
  { id: "invisible", label: "Invisible", hint: "You look offline but can still chat." },
];

export const IDLE_AFTER_MS = 5 * 60 * 1000;

export function isStatus(value: unknown): value is Status {
  return value === "online" || value === "idle" || value === "dnd" || value === "invisible";
}

/**
 * What to show next to someone. `live` says whether they are connected right now. Invisible
 * people never show as online, and people who are not connected show as offline.
 */
export function shownStatus(chosen: Status | null | undefined, live: boolean, liveState?: ShownStatus): ShownStatus {
  if (!live) return "offline";
  if (chosen === "invisible") return "offline";
  if (liveState && liveState !== "offline") return liveState;
  return chosen === "idle" || chosen === "dnd" ? chosen : "online";
}

export function statusLabel(status: ShownStatus): string {
  if (status === "dnd") return "Do not disturb";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/** The state to announce to others: idle after a quiet spell when the chosen status is online. */
export function announcedStatus(chosen: Status, lastActiveAt: number, now: number): ShownStatus | null {
  if (chosen === "invisible") return null;
  if (chosen === "online" && now - lastActiveAt >= IDLE_AFTER_MS) return "idle";
  return chosen;
}

// ---------------------------------------------------------------------------
// Slowmode and timeouts
// ---------------------------------------------------------------------------

export const SLOWMODE_CHOICES = [0, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 21600] as const;

export function formatSeconds(seconds: number): string {
  if (seconds <= 0) return "Off";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

export const TIMEOUT_CHOICES: { minutes: number; label: string }[] = [
  { minutes: 1, label: "60 seconds" },
  { minutes: 5, label: "5 minutes" },
  { minutes: 10, label: "10 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 1440, label: "1 day" },
  { minutes: 10080, label: "1 week" },
];

/** Seconds until a timeout ends, or 0 when there is none (or it has passed). */
export function timeoutSecondsLeft(until: string | null | undefined, now: number): number {
  if (!until) return 0;
  const end = Date.parse(until);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export function timeoutLabel(secondsLeft: number): string {
  if (secondsLeft <= 0) return "";
  if (secondsLeft < 90) return `${secondsLeft}s left`;
  if (secondsLeft < 5400) return `${Math.round(secondsLeft / 60)} min left`;
  if (secondsLeft < 129600) return `${Math.round(secondsLeft / 3600)} h left`;
  return `${Math.round(secondsLeft / 86400)} d left`;
}

/** Seconds a member still has to wait before the next message in a slow channel (0 = go ahead). */
export function slowmodeWait(slowmodeSeconds: number, lastSentAt: number | null, now: number): number {
  if (slowmodeSeconds <= 0 || lastSentAt === null) return 0;
  return Math.max(0, Math.ceil((lastSentAt + slowmodeSeconds * 1000 - now) / 1000));
}

// ---------------------------------------------------------------------------
// Audit log wording
// ---------------------------------------------------------------------------

export type AuditEntry = {
  id: number;
  action: string;
  actor_id: string | null;
  target_user: string | null;
  target_label: string;
  detail: string;
  created_at: string;
};

/** One sentence for the audit log, e.g. "Bob timed out Carol (10 min)". */
export function describeAudit(entry: AuditEntry, nameOf: (id: string | null) => string): string {
  const actor = nameOf(entry.actor_id);
  const target = entry.target_user ? nameOf(entry.target_user) : "";
  const label = entry.target_label;
  const detail = entry.detail ? ` (${entry.detail})` : "";

  switch (entry.action) {
    case "member_kick": return `${actor} removed ${target || "a member"}`;
    case "member_role": return `${actor} set ${target || "a member"}'s role to ${label || "none"}`;
    case "channel_create": return `${actor} created ${label || "a channel"}`;
    case "channel_delete": return `${actor} deleted ${label || "a channel"}`;
    case "channel_update": return `${actor} updated ${label || "a channel"}${detail}`;
    case "role_create": return `${actor} created the role ${label}`;
    case "role_update": return `${actor} changed the role ${label}`;
    case "role_delete": return `${actor} deleted the role ${label}`;
    case "message_delete": return `${actor} deleted a message by ${target || "a member"}${detail}`;
    case "message_pin": return `${actor} pinned a message by ${target || "a member"}${detail}`;
    case "message_unpin": return `${actor} unpinned a message by ${target || "a member"}${detail}`;
    case "timeout_add": return `${actor} timed out ${target || "a member"}${detail}`;
    case "timeout_remove": return `${actor} lifted the timeout for ${target || "a member"}`;
    case "nickname_change": return `${actor} changed ${target || "a member"}'s nickname${label ? ` to ${label}` : ""}`;
    case "slowmode_change": return `${actor} set slowmode on ${label || "a channel"}${detail}`;
    case "server_update": return `${actor} updated the server`;
    default: return `${actor} did ${entry.action.replace(/_/g, " ")}`;
  }
}

export type NotificationKind = "mention" | "reply" | "everyone";

export function notificationVerb(kind: NotificationKind): string {
  if (kind === "reply") return "replied to you";
  if (kind === "everyone") return "mentioned everyone";
  return "mentioned you";
}

// ---------------------------------------------------------------------------
// Search helpers
// ---------------------------------------------------------------------------

export type SearchHas = "file" | "link" | null;

/** Wraps matches in a message so the sheet can bold them. Case-insensitive, no regex input. */
export function highlightParts(text: string, query: string): { text: string; hit: boolean }[] {
  const needle = query.trim();
  if (!needle) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const target = needle.toLowerCase();
  const parts: { text: string; hit: boolean }[] = [];
  let from = 0;

  for (;;) {
    const index = lower.indexOf(target, from);
    if (index === -1) break;
    if (index > from) parts.push({ text: text.slice(from, index), hit: false });
    parts.push({ text: text.slice(index, index + target.length), hit: true });
    from = index + target.length;
  }

  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts.length > 0 ? parts : [{ text, hit: false }];
}
