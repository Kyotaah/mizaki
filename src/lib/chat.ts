import { supabase } from "./supabase";

export type ServerRow = {
  id: string;
  name: string;
  description: string;
  icon_url: string | null;
  owner_id: string;
  is_public: boolean;
  invite_code: string;
  created_at: string;
};

export type RoleRow = {
  id: string;
  server_id: string;
  name: string;
  color: string;
  position: number;
  is_default: boolean;
  can_manage_channels: boolean;
  can_manage_members: boolean;
  can_manage_roles: boolean;
  can_delete_messages: boolean;
  can_manage_server: boolean;
};

export type ChannelRow = {
  id: string;
  server_id: string;
  name: string;
  topic: string;
  position: number;
  /** Seconds a member must wait between messages (0 = off). Needs the Discord features migration. */
  slowmode_seconds?: number;
};

export type MemberRow = {
  server_id: string;
  user_id: string;
  role_id: string | null;
  joined_at: string;
  /** Name shown in this server only. */
  nickname?: string | null;
  /** While this is in the future the member cannot send messages. */
  timed_out_until?: string | null;
};

export type ChatAttachment = {
  id: string;
  path: string;
  name: string;
  mimeType: string;
  size: number;
};

export type ChatAttachmentScope =
  | { kind: "server"; id: string }
  | { kind: "dm"; id: string };

export type MessageRow = {
  id: number;
  channel_id: string;
  server_id: string;
  author_id: string;
  content: string;
  reply_to: number | null;
  attachments: ChatAttachment[];
  created_at: string;
  edited_at: string | null;
};

export type ReactionRow = {
  id: number;
  message_id: number;
  server_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type PersonRow = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  decoration_id?: string | null;
  status?: "online" | "idle" | "dnd" | "invisible";
  custom_status?: string;
};

export const MESSAGE_MAX_LENGTH = 2000;
export const PAGE_SIZE = 50;
export const CHAT_ATTACHMENT_MAX_FILES = 8;
export const CHAT_ATTACHMENT_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const CHAT_ATTACHMENT_MAX_TOTAL_BYTES = 50 * 1024 * 1024;

const CHAT_MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/webm": "weba",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
  "application/zip": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

const CHAT_EXTENSION_TYPES: Record<string, string> = Object.fromEntries(
  Object.entries(CHAT_MIME_EXTENSIONS).map(([mime, extension]) => [extension, mime])
);

export const CHAT_ATTACHMENT_ACCEPT = Object.entries(CHAT_MIME_EXTENSIONS)
  .flatMap(([mime, extension]) => [mime, "." + extension])
  .join(",");

export function chatAttachmentMimeType(file: File): string {
  if (file.type && CHAT_MIME_EXTENSIONS[file.type]) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return CHAT_EXTENSION_TYPES[extension] ?? "";
}

export function mergeChatFiles(current: File[], incoming: File[]): File[] {
  const combined = [...current, ...incoming];
  if (combined.length > CHAT_ATTACHMENT_MAX_FILES) {
    throw new Error("You can attach up to 8 files per message.");
  }

  let totalBytes = 0;
  for (const file of combined) {
    if (!chatAttachmentMimeType(file)) {
      throw new Error("That file type isn't supported. Use images, GIFs, video, audio, PDF, or common documents.");
    }
    if (file.size < 1 || file.size > CHAT_ATTACHMENT_MAX_FILE_BYTES) {
      throw new Error("Each attachment must be 25 MB or smaller.");
    }
    totalBytes += file.size;
  }
  if (totalBytes > CHAT_ATTACHMENT_MAX_TOTAL_BYTES) {
    throw new Error("Attachments must total 50 MB or less per message.");
  }
  return combined;
}

export async function uploadChatAttachments(
  userId: string,
  scope: ChatAttachmentScope,
  files: File[]
): Promise<ChatAttachment[]> {
  if (files.length === 0) return [];
  if (!supabase) throw new Error("Chat media storage is unavailable.");
  mergeChatFiles([], files);

  const uploadedPaths: string[] = [];
  const attachments: ChatAttachment[] = [];
  const storage = supabase.storage.from("chat-media");
  const folder = scope.kind === "server" ? "servers" : "dms";

  try {
    for (const file of files) {
      const mimeType = chatAttachmentMimeType(file);
      const id = crypto.randomUUID();
      const path = `${userId}/${folder}/${scope.id}/${id}.${CHAT_MIME_EXTENSIONS[mimeType]}`;
      const { error } = await storage.upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: mimeType,
      });
      if (error) throw error;
      uploadedPaths.push(path);
      attachments.push({ id, path, name: file.name, mimeType, size: file.size });
    }
    return attachments;
  } catch (error) {
    if (uploadedPaths.length > 0) {
      await storage.remove(uploadedPaths).catch(() => undefined);
    }
    const message = typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : "Unknown Storage error.";
    if (/bucket.*not found|not found.*bucket/i.test(message)) {
      throw new Error(`CHAT_MEDIA_UPLOAD_BUCKET:${message}`);
    }
    if (/row-level security|permission denied/i.test(message)) {
      throw new Error(`CHAT_MEDIA_UPLOAD_PERMISSION:${message}`);
    }
    throw new Error(`CHAT_MEDIA_UPLOAD:${message}`);
  }
}

export async function removeChatAttachments(attachments: ChatAttachment[]): Promise<void> {
  if (!supabase || attachments.length === 0) return;
  const paths = attachments.map((attachment) => attachment.path);
  const { error } = await supabase.storage.from("chat-media").remove(paths);
  if (error) throw error;
}

export function clipboardChatFiles(data: DataTransfer): File[] {
  return Array.from(data.items)
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
}

const SERVER_FIELDS = "id, name, description, icon_url, owner_id, is_public, invite_code, created_at";
const ROLE_FIELDS =
  "id, server_id, name, color, position, is_default, can_manage_channels, can_manage_members, can_manage_roles, can_delete_messages, can_manage_server";
const MESSAGE_FIELDS = "id, channel_id, server_id, author_id, content, reply_to, attachments, created_at, edited_at";

function client() {
  if (!supabase) {
    throw new Error("Chat needs a connected Supabase project. See the setup guide in the README.");
  }
  return supabase;
}

/** Turns database errors into short, friendly sentences. */
export function friendlyError(error: unknown): string {
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : "";

  if (/^CHAT_MEDIA_UPLOAD_PERMISSION:/i.test(message)) {
    return "MIZAKI couldn't upload this media. Run supabase/migrations/20261208160000_chat_media_attachments.sql in Supabase → SQL Editor; it creates the private chat-media bucket and its upload policies.";
  }
  if (/^CHAT_MEDIA_UPLOAD_BUCKET:/i.test(message)) {
    return "The chat-media Storage bucket is missing. Run supabase/migrations/20261208160000_chat_media_attachments.sql in Supabase → SQL Editor, then try again.";
  }
  if (/^CHAT_MEDIA_UPLOAD:/i.test(message)) {
    return "MIZAKI couldn't upload this media: " + message.replace(/^CHAT_MEDIA_UPLOAD:\s*/i, "");
  }
  if (/row-level security|permission denied/i.test(message)) {
    return "You do not have permission to do that.";
  }
  if (/duplicate key|already exists/i.test(message)) {
    return "That name is already taken here.";
  }
  if (/violates check constraint/i.test(message)) {
    return "That value is not allowed. Check the length and characters.";
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return "Cannot reach MIZAKI right now. Check your connection.";
  }

  return message || "Something went wrong. Please try again.";
}

export async function listMyServers(userId: string): Promise<ServerRow[]> {
  const db = client();

  const { data: memberships, error } = await db
    .from("server_members")
    .select("server_id")
    .eq("user_id", userId);

  if (error) throw error;

  const ids = ((memberships ?? []) as { server_id: string }[]).map((row) => row.server_id);
  if (ids.length === 0) return [];

  const { data, error: serverError } = await db
    .from("servers")
    .select(SERVER_FIELDS)
    .in("id", ids)
    .order("created_at", { ascending: true });

  if (serverError) throw serverError;
  return (data ?? []) as ServerRow[];
}

export async function discoverServers(): Promise<ServerRow[]> {
  const { data, error } = await client()
    .from("servers")
    .select(SERVER_FIELDS)
    .eq("is_public", true)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) throw error;
  return (data ?? []) as ServerRow[];
}

export async function createServer(name: string, description: string, isPublic: boolean): Promise<string> {
  const { data, error } = await client().rpc("create_server", {
    p_name: name,
    p_description: description,
    p_is_public: isPublic,
  });

  if (error) throw error;
  return data as string;
}

export async function joinServer(invite: string): Promise<string> {
  const { data, error } = await client().rpc("join_server", { p_invite: invite });
  if (error) throw error;
  return data as string;
}

export async function rotateInvite(serverId: string): Promise<string> {
  const { data, error } = await client().rpc("rotate_invite_code", { p_server: serverId });
  if (error) throw error;
  return data as string;
}

export async function leaveServer(serverId: string, userId: string): Promise<void> {
  const { error } = await client()
    .from("server_members")
    .delete()
    .eq("server_id", serverId)
    .eq("user_id", userId);

  if (error) throw error;
}

export async function deleteServer(serverId: string): Promise<void> {
  const { error } = await client().from("servers").delete().eq("id", serverId);
  if (error) throw error;
}

export async function updateServer(
  serverId: string,
  changes: { name?: string; description?: string; is_public?: boolean }
): Promise<ServerRow> {
  const { data, error } = await client()
    .from("servers")
    .update(changes)
    .eq("id", serverId)
    .select(SERVER_FIELDS)
    .single();

  if (error) throw error;
  return data as ServerRow;
}

export async function listChannels(serverId: string): Promise<ChannelRow[]> {
  const db = client();
  const run = (columns: string) =>
    db.from("channels").select(columns).eq("server_id", serverId)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

  // Slowmode arrives with the Discord features migration; fall back until it is applied.
  let result = await run("id, server_id, name, topic, position, slowmode_seconds");
  if (result.error) result = await run("id, server_id, name, topic, position");
  if (result.error) throw result.error;
  return (result.data ?? []) as unknown as ChannelRow[];
}

export function normalizeChannelName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 30);
}

export async function createChannel(serverId: string, name: string, topic: string, position: number): Promise<ChannelRow> {
  const { data, error } = await client()
    .from("channels")
    .insert({ server_id: serverId, name, topic, position })
    .select("id, server_id, name, topic, position")
    .single();

  if (error) throw error;
  return data as ChannelRow;
}

export async function deleteChannel(channelId: string): Promise<void> {
  const { error } = await client().from("channels").delete().eq("id", channelId);
  if (error) throw error;
}

export async function listRoles(serverId: string): Promise<RoleRow[]> {
  const { data, error } = await client()
    .from("server_roles")
    .select(ROLE_FIELDS)
    .eq("server_id", serverId)
    .order("position", { ascending: true });

  if (error) throw error;
  return (data ?? []) as RoleRow[];
}

export type RolePermission =
  | "can_manage_channels"
  | "can_manage_members"
  | "can_manage_roles"
  | "can_delete_messages"
  | "can_manage_server";

export type RoleInput = {
  name: string;
  color: string;
  position: number;
} & Record<RolePermission, boolean>;

export async function createRole(serverId: string, values: RoleInput): Promise<RoleRow> {
  const { data, error } = await client()
    .from("server_roles")
    .insert({ server_id: serverId, ...values })
    .select(ROLE_FIELDS)
    .single();

  if (error) throw error;
  return data as RoleRow;
}

export async function updateRole(roleId: string, values: RoleInput): Promise<RoleRow> {
  const { data, error } = await client()
    .from("server_roles")
    .update(values)
    .eq("id", roleId)
    .select(ROLE_FIELDS)
    .single();

  if (error) throw error;
  return data as RoleRow;
}

export async function deleteRole(roleId: string): Promise<void> {
  const { error } = await client().from("server_roles").delete().eq("id", roleId);
  if (error) throw error;
}

export async function listMembers(serverId: string): Promise<MemberRow[]> {
  const db = client();
  const run = (columns: string) =>
    db.from("server_members").select(columns).eq("server_id", serverId)
      .order("joined_at", { ascending: true })
      .limit(500);

  // Nicknames and timeouts arrive with the Discord features migration.
  let result = await run("server_id, user_id, role_id, joined_at, nickname, timed_out_until");
  if (result.error) result = await run("server_id, user_id, role_id, joined_at");
  if (result.error) throw result.error;
  return (result.data ?? []) as unknown as MemberRow[];
}

export async function setMemberRole(serverId: string, userId: string, roleId: string): Promise<void> {
  const { error } = await client()
    .from("server_members")
    .update({ role_id: roleId })
    .eq("server_id", serverId)
    .eq("user_id", userId);

  if (error) throw error;
}

export async function removeMember(serverId: string, userId: string): Promise<void> {
  await leaveServer(serverId, userId);
}

export async function loadMessages(channelId: string, beforeId?: number): Promise<MessageRow[]> {
  let query = client()
    .from("messages")
    .select(MESSAGE_FIELDS)
    .eq("channel_id", channelId)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);

  if (beforeId !== undefined) query = query.lt("id", beforeId);

  const { data, error } = await query;
  if (error) throw error;

  return ((data ?? []) as MessageRow[]).reverse();
}

/** A window of messages around one message (used when jumping to a pin or a search result). */
export async function loadMessagesAround(channelId: string, messageId: number): Promise<MessageRow[]> {
  const db = client();
  const [before, after] = await Promise.all([
    db.from("messages").select(MESSAGE_FIELDS).eq("channel_id", channelId)
      .lte("id", messageId).order("id", { ascending: false }).limit(30),
    db.from("messages").select(MESSAGE_FIELDS).eq("channel_id", channelId)
      .gt("id", messageId).order("id", { ascending: true }).limit(30),
  ]);
  if (before.error) throw before.error;
  if (after.error) throw after.error;
  const rows = [...((before.data ?? []) as unknown as MessageRow[]), ...((after.data ?? []) as unknown as MessageRow[])];
  return rows.sort((a, b) => a.id - b.id);
}

export async function sendMessage(
  channelId: string,
  authorId: string,
  content: string,
  replyTo: number | null = null,
  attachments: ChatAttachment[] = []
): Promise<MessageRow> {
  const trimmed = content.trim();
  if ((!trimmed && attachments.length === 0) || trimmed.length > MESSAGE_MAX_LENGTH) {
    throw new Error("Write a message or attach a file. Messages can be up to 2000 characters.");
  }
  const { data, error } = await client()
    .from("messages")
    .insert({ channel_id: channelId, author_id: authorId, content: trimmed, reply_to: replyTo, attachments })
    .select(MESSAGE_FIELDS)
    .single();

  if (error) throw error;
  return data as MessageRow;
}

export async function editMessage(id: number, content: string): Promise<MessageRow> {
  const { data, error } = await client()
    .from("messages")
    .update({ content })
    .eq("id", id)
    .select(MESSAGE_FIELDS)
    .single();

  if (error) throw error;
  return data as MessageRow;
}

export async function deleteMessage(id: number): Promise<void> {
  const db = client();
  const { data: row, error: readError } = await db
    .from("messages")
    .select("attachments")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;

  const attachments = ((row as { attachments?: ChatAttachment[] } | null)?.attachments ?? []);
  const { error } = await db.from("messages").delete().eq("id", id);
  if (error) throw error;

  // The sender can remove their own private uploads. A moderator deleting another
  // member's message may not own those objects; that cleanup is intentionally best-effort.
  if (attachments.length) await removeChatAttachments(attachments).catch(() => undefined);
}

export async function loadReactions(serverId: string): Promise<ReactionRow[]> {
  const { data, error } = await client()
    .from("message_reactions")
    .select("id, message_id, server_id, user_id, emoji, created_at")
    .eq("server_id", serverId);
  if (error) throw error;
  return (data ?? []) as ReactionRow[];
}

export async function toggleMessageReaction(messageId: number, emoji: string): Promise<boolean> {
  const { data, error } = await client().rpc("toggle_message_reaction", {
    p_message: messageId,
    p_emoji: emoji,
  });
  if (error) throw error;
  return Boolean(data);
}

export function subscribeToReactions(serverId: string, onChange: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`reactions:${serverId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "message_reactions", filter: `server_id=eq.${serverId}` },
      onChange
    )
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

export async function loadPeople(ids: string[]): Promise<PersonRow[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];

  const base = "id, username, display_name, avatar_url";
  const db = client();

  // Ask for the newest columns first and fall back one step at a time, so an app that is ahead
  // of its database keeps working.
  for (const extra of [", decoration_id, status, custom_status", ", decoration_id", ""]) {
    const result = await db.from("profiles").select(base + extra).in("id", unique);
    if (!result.error) return (result.data ?? []) as unknown as PersonRow[];
    if (extra === "") throw result.error;
  }
  return [];
}

export type MessageHandlers = {
  onInsert: (message: MessageRow) => void;
  onUpdate: (message: MessageRow) => void;
  onDelete: (id: number) => void;
  /** Called every time the connection (re)opens, so the UI can fill in anything it missed. */
  onConnected: () => void;
};

/**
 * Subscribes to live changes for one channel. Returns a function that unsubscribes.
 *
 * Inserts and updates are filtered by channel on the server (and row-level security means a
 * client only ever receives rows from servers it belongs to). Deletes cannot be filtered by
 * Supabase Realtime and carry only the message id, so they are matched by id on the client.
 */
export function subscribeToChannel(channelId: string, handlers: MessageHandlers): () => void {
  const db = client();

  const channel = db
    .channel(`messages:${channelId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `channel_id=eq.${channelId}` },
      (payload) => handlers.onInsert(payload.new as MessageRow)
    )
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages", filter: `channel_id=eq.${channelId}` },
      (payload) => handlers.onUpdate(payload.new as MessageRow)
    )
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (payload) => {
      const id = (payload.old as { id?: number }).id;
      if (typeof id === "number") handlers.onDelete(id);
    })
    .subscribe((status: string) => {
      if (status === "SUBSCRIBED") handlers.onConnected();
    });

  return () => {
    void db.removeChannel(channel);
  };
}

/** Splits text into plain and link parts. Only http(s) links are ever turned into anchors. */
export type TextPart = { text: string; href?: string };

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /https?:\/\/[^\s<>"']+/gi;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    let url = match[0];
    // Trailing punctuation usually belongs to the sentence, not the link.
    const trimmed = url.replace(/[.,;:!?)\]}]+$/, "");
    const trailing = url.slice(trimmed.length);
    url = trimmed;

    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: url, href: url });
    if (trailing) parts.push({ text: trailing });
    last = match.index + match[0].length;
  }

  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function initialsOf(name: string): string {
  const cleaned = name.trim();
  return (cleaned.slice(0, 1) || "?").toUpperCase();
}

export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";

  return new Intl.DateTimeFormat(undefined, { month: "long", day: "numeric", year: "numeric" }).format(date);
}

export type MessageGroup = {
  key: string;
  dayLabel: string | null;
  authorId: string;
  messages: MessageRow[];
};

/** Groups consecutive messages from one author (within 5 minutes) and marks day changes. */
export function groupMessages(messages: MessageRow[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let previous: MessageRow | null = null;

  for (const message of messages) {
    const last = groups[groups.length - 1];
    const newDay =
      !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
    const closeInTime =
      previous !== null &&
      new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() < 5 * 60 * 1000;

    if (last && !newDay && closeInTime && last.authorId === message.author_id) {
      last.messages.push(message);
    } else {
      groups.push({
        key: String(message.id),
        dayLabel: newDay ? formatDayLabel(message.created_at) : null,
        authorId: message.author_id,
        messages: [message],
      });
    }

    previous = message;
  }

  return groups;
}


/* Direct messages */

export type DMMessageRow = {
  id: number;
  conversation_id: string;
  author_id: string;
  content: string;
  reply_to: number | null;
  attachments: ChatAttachment[];
  created_at: string;
  edited_at: string | null;
};

export type DMReactionRow = {
  id: number;
  message_id: number;
  conversation_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type DMThread = {
  id: string;
  person: PersonRow;
  latest_message: DMMessageRow | null;
};

const DM_MESSAGE_FIELDS = "id, conversation_id, author_id, content, reply_to, attachments, created_at, edited_at";

/** Lists the signed-in member's one-to-one conversations and their latest message. */
export async function listDMThreads(userId: string): Promise<DMThread[]> {
  const db = client();
  const { data: memberships, error: membershipError } = await db
    .from("dm_participants")
    .select("conversation_id")
    .eq("user_id", userId);

  if (membershipError) throw membershipError;
  const conversationIds = [...new Set(
    ((memberships ?? []) as { conversation_id: string }[]).map((row) => row.conversation_id)
  )];
  if (conversationIds.length === 0) return [];

  const { data: conversations, error: conversationError } = await db
    .from("dm_conversations")
    .select("id")
    .in("id", conversationIds)
    .eq("is_group", false)
    .order("created_at", { ascending: false })
    .limit(100);

  if (conversationError) throw conversationError;
  const ids = ((conversations ?? []) as { id: string }[]).map((row) => row.id);
  if (ids.length === 0) return [];

  const { data: participants, error: participantsError } = await db
    .from("dm_participants")
    .select("conversation_id, user_id")
    .in("conversation_id", ids)
    .neq("user_id", userId);

  if (participantsError) throw participantsError;
  const otherParticipants = (participants ?? []) as { conversation_id: string; user_id: string }[];
  const people = await loadPeople(otherParticipants.map((row) => row.user_id));
  const peopleById = new Map(people.map((person) => [person.id, person]));

  const { data: recentMessages, error: messagesError } = await db
    .from("dm_messages")
    .select(DM_MESSAGE_FIELDS)
    .in("conversation_id", ids)
    .order("id", { ascending: false })
    .limit(500);

  if (messagesError) throw messagesError;
  const latestByConversation = new Map<string, DMMessageRow>();
  for (const message of (recentMessages ?? []) as DMMessageRow[]) {
    if (!latestByConversation.has(message.conversation_id)) {
      latestByConversation.set(message.conversation_id, message);
    }
  }

  return otherParticipants.flatMap((participant) => {
    const person = peopleById.get(participant.user_id);
    if (!person) return [];
    return [{
      id: participant.conversation_id,
      person,
      latest_message: latestByConversation.get(participant.conversation_id) ?? null,
    }];
  }).sort((a, b) => {
    const aTime = a.latest_message?.created_at ?? "";
    const bTime = b.latest_message?.created_at ?? "";
    return bTime.localeCompare(aTime);
  });
}

/** Loads the newest page of messages in a conversation, in display order. */
export async function loadDMMessages(conversationId: string): Promise<DMMessageRow[]> {
  const { data, error } = await client()
    .from("dm_messages")
    .select(DM_MESSAGE_FIELDS)
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(PAGE_SIZE);

  if (error) throw error;
  return ((data ?? []) as DMMessageRow[]).reverse();
}

/** Resolves a MIZAKI username and asks the server-side RPC to create/reuse the private thread. */
export async function startDirectMessage(username: string): Promise<string> {
  const normalized = username.trim().replace(/^@/, "");
  if (!/^[a-zA-Z0-9_-]{3,20}$/.test(normalized)) {
    throw new Error("Enter a valid MIZAKI username.");
  }

  const { data: person, error: personError } = await client()
    .from("profiles")
    .select("id")
    .ilike("username", normalized)
    .maybeSingle();

  if (personError) throw personError;
  if (!person) throw new Error("That MIZAKI member could not be found.");

  const { data, error } = await client().rpc("create_direct_message", {
    p_user: (person as { id: string }).id,
  });
  if (error) throw error;
  if (typeof data !== "string") throw new Error("Could not start that conversation.");
  return data;
}

/** Sends a private text message; RLS verifies membership and authorship. */
export async function sendDMMessage(
  conversationId: string,
  authorId: string,
  content: string,
  replyTo: number | null = null,
  attachments: ChatAttachment[] = []
): Promise<DMMessageRow> {
  const trimmed = content.trim();
  if ((!trimmed && attachments.length === 0) || trimmed.length > MESSAGE_MAX_LENGTH) {
    throw new Error("Write a message or attach a file. Messages can be up to 2000 characters.");
  }

  const { data, error } = await client()
    .from("dm_messages")
    .insert({ conversation_id: conversationId, author_id: authorId, content: trimmed, reply_to: replyTo, attachments })
    .select(DM_MESSAGE_FIELDS)
    .single();

  if (error) throw error;
  return data as DMMessageRow;
}

/** Updates a private message. RLS allows only its author to edit it. */
export async function editDMMessage(id: number, content: string): Promise<DMMessageRow> {
  const trimmed = content.trim();
  if (!trimmed || trimmed.length > MESSAGE_MAX_LENGTH) {
    throw new Error("Messages must be between 1 and 2000 characters.");
  }
  const { data, error } = await client()
    .from("dm_messages")
    .update({ content: trimmed })
    .eq("id", id)
    .select(DM_MESSAGE_FIELDS)
    .single();
  if (error) throw error;
  return data as DMMessageRow;
}

/** Deletes a private message. RLS verifies authorship and conversation membership. */
export async function deleteDMMessage(id: number): Promise<void> {
  const db = client();
  const { data: row, error: readError } = await db
    .from("dm_messages")
    .select("attachments")
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;

  const attachments = ((row as { attachments?: ChatAttachment[] } | null)?.attachments ?? []);
  const { error } = await db.from("dm_messages").delete().eq("id", id);
  if (error) throw error;

  if (attachments.length) await removeChatAttachments(attachments).catch(() => undefined);
}

/** Loads reactions visible to members of the specified private conversation. */
export async function loadDMReactions(conversationId: string): Promise<DMReactionRow[]> {
  const { data, error } = await client()
    .from("dm_message_reactions")
    .select("id, message_id, conversation_id, user_id, emoji, created_at")
    .eq("conversation_id", conversationId);
  if (error) throw error;
  return (data ?? []) as DMReactionRow[];
}

/** Toggles a DM reaction through a membership-checked server function. */
export async function toggleDMMessageReaction(messageId: number, emoji: string): Promise<boolean> {
  const { data, error } = await client().rpc("toggle_dm_message_reaction", {
    p_message: messageId,
    p_emoji: emoji,
  });
  if (error) throw error;
  return Boolean(data);
}

/** Keeps private-message reactions live for both participants. */
export function subscribeToDMReactions(conversationId: string, onChange: () => void): () => void {
  const db = client();
  const channel = db
    .channel(`dm-reactions:${conversationId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "dm_message_reactions", filter: `conversation_id=eq.${conversationId}` },
      onChange
    )
    .subscribe();
  return () => { void db.removeChannel(channel); };
}

/** Subscribes to new messages for a conversation. Returns an unsubscribe function. */
export function subscribeToDM(
  conversationId: string,
  onInsert: (message: DMMessageRow) => void
): () => void {
  const db = client();
  const channel = db
    .channel(`dm-messages:${conversationId}:${Math.random().toString(36).slice(2, 8)}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "dm_messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => onInsert(payload.new as DMMessageRow)
    )
    .subscribe();

  return () => {
    void db.removeChannel(channel);
  };
}
