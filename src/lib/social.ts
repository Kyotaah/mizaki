import { supabase } from "./supabase";
import type { AuditEntry, NotificationKind, SearchHas, Status } from "./discord";
import type { MessageRow } from "./chat";

/**
 * Calls for the Discord-style features (pins, search, notifications, status, moderation).
 * Every one of them needs supabase/migrations/20261209120000_discord_features.sql. Until it
 * is applied the reads quietly return nothing and the writes explain what to run.
 */

function client() {
  if (!supabase) throw new Error("Chat needs a connected Supabase project. See the setup guide in the README.");
  return supabase;
}

const MISSING = /could not find the (function|table)|does not exist|schema cache|relation .* does not exist/i;

/** True when the error just means the migration has not been applied yet. */
export function migrationMissing(error: unknown): boolean {
  const message = typeof error === "object" && error !== null && "message" in error
    ? String((error as { message: unknown }).message)
    : "";
  return MISSING.test(message);
}

export const MIGRATION_HINT =
  "This needs the Discord features update. Run supabase/migrations/20261209120000_discord_features.sql in Supabase → SQL Editor.";

function explain(error: unknown): never {
  if (migrationMissing(error)) throw new Error(MIGRATION_HINT);
  throw error;
}

// --- Pins -------------------------------------------------------------------

export async function listPinnedIds(channelId: string): Promise<number[]> {
  const { data, error } = await client()
    .from("message_pins").select("message_id").eq("channel_id", channelId)
    .order("pinned_at", { ascending: false });
  if (error) {
    if (migrationMissing(error)) return [];
    throw error;
  }
  return ((data ?? []) as { message_id: number }[]).map((row) => row.message_id);
}

export async function listPinnedMessages(channelId: string): Promise<MessageRow[]> {
  const ids = await listPinnedIds(channelId);
  if (ids.length === 0) return [];
  const { data, error } = await client().from("messages").select("*").in("id", ids);
  if (error) throw error;
  const rows = (data ?? []) as MessageRow[];
  // Newest pin first, the same order as the ids.
  return ids.map((id) => rows.find((row) => row.id === id)).filter((row): row is MessageRow => Boolean(row));
}

export async function setPinned(messageId: number, pinned: boolean): Promise<void> {
  const { error } = await client().rpc("set_message_pin", { p_message: messageId, p_pinned: pinned });
  if (error) explain(error);
}

export function subscribeToPins(channelId: string, onChange: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`pins:${channelId}:${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "message_pins", filter: `channel_id=eq.${channelId}` }, onChange)
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

// --- Search -----------------------------------------------------------------

export type SearchOptions = {
  query: string;
  channelId?: string | null;
  authorId?: string | null;
  has?: SearchHas;
  before?: number | null;
};

export async function searchMessages(serverId: string, options: SearchOptions): Promise<MessageRow[]> {
  const { data, error } = await client().rpc("search_messages", {
    p_server: serverId,
    p_query: options.query,
    p_channel: options.channelId ?? null,
    p_author: options.authorId ?? null,
    p_has: options.has ?? null,
    p_before: options.before ?? null,
    p_limit: 25,
  });
  if (error) explain(error);
  return (data ?? []) as MessageRow[];
}

// --- Notifications ----------------------------------------------------------

export type NotificationRow = {
  id: number;
  kind: NotificationKind;
  server_id: string;
  channel_id: string;
  message_id: number;
  actor_id: string | null;
  preview: string;
  created_at: string;
  read_at: string | null;
};

export async function listNotifications(limit = 40): Promise<NotificationRow[]> {
  const { data, error } = await client()
    .from("notifications")
    .select("id, kind, server_id, channel_id, message_id, actor_id, preview, created_at, read_at")
    .order("id", { ascending: false })
    .limit(limit);
  if (error) {
    if (migrationMissing(error)) return [];
    throw error;
  }
  return (data ?? []) as NotificationRow[];
}

export async function markNotificationsRead(ids?: number[]): Promise<void> {
  const { error } = await client().rpc("mark_notifications_read", { p_ids: ids ?? null });
  if (error && !migrationMissing(error)) throw error;
}

export function subscribeToNotifications(userId: string, onChange: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`notifications:${userId}:${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, onChange)
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

// --- Status -----------------------------------------------------------------

export type MyStatus = { status: Status; custom_status: string; read_receipts: boolean };

export async function loadMyStatus(userId: string): Promise<MyStatus | null> {
  const { data, error } = await client()
    .from("profiles").select("status, custom_status, read_receipts").eq("id", userId).maybeSingle();
  if (error) {
    if (migrationMissing(error)) return null;
    throw error;
  }
  return (data as MyStatus | null) ?? null;
}

export async function saveMyStatus(change: { status?: Status; custom?: string; readReceipts?: boolean }): Promise<void> {
  const { error } = await client().rpc("set_my_status", {
    p_status: change.status ?? null,
    p_custom: change.custom ?? null,
    p_read_receipts: change.readReceipts ?? null,
  });
  if (error) explain(error);
}

// --- Direct message receipts ------------------------------------------------

/** When the other person last opened the conversation, or null when receipts are off or unknown. */
export async function peerSeenAt(conversationId: string): Promise<string | null> {
  const { data, error } = await client().rpc("dm_peer_seen", { p_conversation: conversationId });
  if (error) {
    if (migrationMissing(error)) return null;
    throw error;
  }
  return (data as string | null) ?? null;
}

// --- Moderation -------------------------------------------------------------

export async function saveNickname(serverId: string, userId: string, nickname: string): Promise<void> {
  const { error } = await client().rpc("set_member_nickname", {
    p_server: serverId, p_user: userId, p_nickname: nickname,
  });
  if (error) explain(error);
}

export async function saveSlowmode(channelId: string, seconds: number): Promise<void> {
  const { error } = await client().rpc("set_channel_slowmode", { p_channel: channelId, p_seconds: seconds });
  if (error) explain(error);
}

/** Minutes of 0 lifts the timeout. Returns when it ends. */
export async function timeoutMember(serverId: string, userId: string, minutes: number): Promise<string | null> {
  const { data, error } = await client().rpc("timeout_member", {
    p_server: serverId, p_user: userId, p_minutes: minutes,
  });
  if (error) explain(error);
  return (data as string | null) ?? null;
}

export async function listAuditLog(serverId: string, before?: number): Promise<AuditEntry[]> {
  let query = client()
    .from("server_audit_log")
    .select("id, action, actor_id, target_user, target_label, detail, created_at")
    .eq("server_id", serverId)
    .order("id", { ascending: false })
    .limit(50);
  if (before !== undefined) query = query.lt("id", before);
  const { data, error } = await query;
  if (error) explain(error);
  return (data ?? []) as AuditEntry[];
}

// --- Live changes to a server's members and channels -------------------------

/** Tells the chat screen when nicknames, timeouts, roles or slowmode change so it can refresh. */
export function subscribeToServerMeta(serverId: string, onMembers: () => void, onChannels: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`server-meta:${serverId}:${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "server_members", filter: `server_id=eq.${serverId}` }, onMembers)
    .on("postgres_changes", { event: "*", schema: "public", table: "channels", filter: `server_id=eq.${serverId}` }, onChannels)
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

/** Tells an open conversation when the other person opens it (their "seen" time moved). */
export function subscribeToPeerSeen(conversationId: string, onChange: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`dm-seen:${conversationId}:${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "dm_participants", filter: `conversation_id=eq.${conversationId}` }, onChange)
    .subscribe();
  return () => { void db.removeChannel(channel); };
}
