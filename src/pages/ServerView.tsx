import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowUp, ArrowDown, ChevronDown, ChevronLeft, Copy, Hash, Lock, Pencil, Plus, Reply, Settings as SettingsIcon, SmilePlus, Trash2, UserMinus, Users, X } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import {
  MESSAGE_MAX_LENGTH,
  PAGE_SIZE,
  deleteMessage,
  editMessage,
  formatClock,
  friendlyError,
  groupMessages,
  listChannels,
  listMembers,
  listMyServers,
  listRoles,
  loadMessages,
  loadReactions,
  loadPeople,
  removeMember,
  sendMessage,
  uploadChatAttachments,
  removeChatAttachments,
  mergeChatFiles,
  clipboardChatFiles,
  setMemberRole,
  subscribeToChannel,
  subscribeToReactions,
  toggleMessageReaction,
  type ChannelRow,
  type MemberRow,
  type ChatAttachment,
  type MessageRow,
  type ReactionRow,
  type PersonRow,
  type RoleRow,
  type ServerRow,
} from "../lib/chat";
import { Avatar } from "../components/Avatar";
import { ServerSettings } from "../components/ServerSettings";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { MenuSelect } from "../components/MenuSelect";
import { EmojiPicker } from "../components/EmojiPicker";
import { MessageInteractions, type MessageAction } from "../components/MessageInteractions";
import { SmartMessageContent } from "../components/SmartMessageContent";
import { ChatAttachmentPicker } from "../components/ChatAttachmentPicker";
import { MessageAttachments } from "../components/MessageAttachments";

type Permission =
  | "can_manage_channels"
  | "can_manage_members"
  | "can_manage_roles"
  | "can_delete_messages"
  | "can_manage_server";

type PendingConfirmation = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "danger" | "accent";
  action: () => Promise<void>;
};

function mergeMessages(current: MessageRow[], incoming: MessageRow[]): MessageRow[] {
  const byId = new Map<number, MessageRow>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function ServerView({ session }: { session: AppSession }) {
  const { serverId = "", channelId } = useParams<{ serverId: string; channelId: string }>();
  const navigate = useNavigate();
  const me = session.user.id;

  const [servers, setServers] = useState<ServerRow[] | null>(null);
  const [channels, setChannels] = useState<ChannelRow[] | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [people, setPeople] = useState<Record<string, PersonRow>>({});
  const [loadError, setLoadError] = useState("");

  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [reactions, setReactions] = useState<ReactionRow[]>([]);
  const [reactionBusy, setReactionBusy] = useState<Set<string>>(() => new Set());
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<number | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [chatError, setChatError] = useState("");

  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [sendError, setSendError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [replyTarget, setReplyTarget] = useState<MessageRow | null>(null);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [confirmationBusy, setConfirmationBusy] = useState(false);

  const [navOpen, setNavOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [panelsScrimMounted, setPanelsScrimMounted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [expandedMember, setExpandedMember] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);

  useEffect(() => {
    if (navOpen || membersOpen) {
      setPanelsScrimMounted(true);
      return;
    }
    if (!panelsScrimMounted) return;
    const timeout = window.setTimeout(() => setPanelsScrimMounted(false), 460);
    return () => window.clearTimeout(timeout);
  }, [navOpen, membersOpen, panelsScrimMounted]);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);
  const restoreRef = useRef<{ height: number; top: number } | null>(null);
  const sendingRef = useRef(false);
  const peopleRef = useRef<Record<string, PersonRow>>({});
  const requestedRef = useRef<Set<string>>(new Set());

  const ensurePeople = useCallback(async (ids: string[]) => {
    const missing = [...new Set(ids)].filter((id) => !requestedRef.current.has(id));
    if (missing.length === 0) return;

    missing.forEach((id) => requestedRef.current.add(id));

    try {
      const rows = await loadPeople(missing);
      if (rows.length === 0) return;
      const next = { ...peopleRef.current };
      for (const row of rows) next[row.id] = row;
      peopleRef.current = next;
      setPeople(next);
    } catch {
      missing.forEach((id) => requestedRef.current.delete(id));
    }
  }, []);

  const refreshServers = useCallback(async () => {
    try {
      setServers(await listMyServers(me));
    } catch (failure) {
      setLoadError(friendlyError(failure));
      setServers((current) => current ?? []);
    }
  }, [me]);

  useEffect(() => {
    if (!hasSupabaseConfig || session.demo) return;
    void refreshServers();
  }, [refreshServers, session.demo]);

  const server = servers?.find((item) => item.id === serverId) ?? null;
  const inServer = server !== null;

  const loadServerData = useCallback(async () => {
    try {
      const [channelRows, roleRows, memberRows] = await Promise.all([
        listChannels(serverId),
        listRoles(serverId),
        listMembers(serverId),
      ]);
      setChannels(channelRows);
      setRoles(roleRows);
      setMembers(memberRows);
      setLoadError("");
      void ensurePeople(memberRows.map((member) => member.user_id));
    } catch (failure) {
      setLoadError(friendlyError(failure));
      setChannels((current) => current ?? []);
    }
  }, [serverId, ensurePeople]);

  useEffect(() => {
    setChannels(null);
    setMembers([]);
    setRoles([]);
    setMessages([]);
    setReactions([]);
    setReactionPickerMessageId(null);
    setExpandedMember(null);
    setNavOpen(false);
    setMembersOpen(false);
    setSettingsOpen(false);
    if (inServer) void loadServerData();
  }, [serverId, inServer, loadServerData]);

  const channel = channels?.find((item) => item.id === channelId) ?? null;
  const activeChannelId = channel?.id ?? "";

  useEffect(() => {
    if (!activeChannelId) return;

    let cancelled = false;
    let connections = 0;

    setMessages([]);
    setPendingFiles([]);
    setSendError("");
    setHasMore(false);
    setChatError("");
    setLoadingMessages(true);
    setEditingId(null);
    setReplyTarget(null);
    setNavOpen(false);
    stickRef.current = true;

    loadMessages(activeChannelId)
      .then((rows) => {
        if (cancelled) return;
        setMessages((current) => mergeMessages(current, rows));
        setHasMore(rows.length >= PAGE_SIZE);
        setLoadingMessages(false);
        void ensurePeople(rows.map((row) => row.author_id));
      })
      .catch((failure) => {
        if (cancelled) return;
        setChatError(friendlyError(failure));
        setLoadingMessages(false);
      });

    const unsubscribe = subscribeToChannel(activeChannelId, {
      onInsert: (message) => {
        if (cancelled) return;
        setMessages((current) => mergeMessages(current, [message]));
        void ensurePeople([message.author_id]);
      },
      onUpdate: (message) => {
        if (cancelled) return;
        setMessages((current) => current.map((item) => (item.id === message.id ? message : item)));
      },
      onDelete: (id) => {
        if (cancelled) return;
        setMessages((current) => current.filter((item) => item.id !== id));
      },
      onConnected: () => {
        connections += 1;
        // After a dropped connection comes back, fetch anything that arrived while offline.
        if (connections > 1 && !cancelled) {
          loadMessages(activeChannelId)
            .then((rows) => {
              if (!cancelled) setMessages((current) => mergeMessages(current, rows));
            })
            .catch(() => undefined);
        }
      },
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeChannelId, ensurePeople]);

  useEffect(() => {
    if (!serverId || !inServer) return;
    let cancelled = false;
    const refresh = () => {
      void loadReactions(serverId).then((rows) => {
        if (!cancelled) setReactions(rows);
      }).catch(() => undefined);
    };
    refresh();
    const unsubscribe = subscribeToReactions(serverId, refresh);
    return () => { cancelled = true; unsubscribe(); };
  }, [serverId, inServer]);

  async function reactToMessage(messageId: number, emoji: string) {
    const key = `${messageId}:${emoji}`;
    if (reactionBusy.has(key)) return;
    setReactionBusy((current) => new Set(current).add(key));
    try {
      await toggleMessageReaction(messageId, emoji);
      setReactions(await loadReactions(serverId));
    } catch (failure) {
      setChatError(friendlyError(failure));
    } finally {
      setReactionBusy((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  const reactionSummary = useMemo(() => {
    const byMessage = new Map<number, { emoji: string; userIds: string[] }[]>();
    for (const reaction of reactions) {
      const entries = byMessage.get(reaction.message_id) ?? [];
      const existing = entries.find((entry) => entry.emoji === reaction.emoji);
      if (existing) {
        if (!existing.userIds.includes(reaction.user_id)) existing.userIds.push(reaction.user_id);
      } else {
        entries.push({ emoji: reaction.emoji, userIds: [reaction.user_id] });
      }
      byMessage.set(reaction.message_id, entries);
    }
    for (const entries of byMessage.values()) {
      entries.sort((a, b) => b.userIds.length - a.userIds.length || a.emoji.localeCompare(b.emoji));
    }
    return byMessage;
  }, [reactions]);

  function selectReaction(emoji: string) {
    if (reactionPickerMessageId === null) return;
    const messageId = reactionPickerMessageId;
    void reactToMessage(messageId, emoji);
  }

  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;

    if (restoreRef.current) {
      const { height, top } = restoreRef.current;
      element.scrollTop = top + (element.scrollHeight - height);
      restoreRef.current = null;
      return;
    }

    if (stickRef.current) element.scrollTop = element.scrollHeight;
  }, [messages, loadingMessages]);

  function handleScroll() {
    const element = scrollerRef.current;
    if (!element) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 90;
    stickRef.current = nearBottom;
    setShowJump(!nearBottom);
  }

  function jumpToLatest() {
    const element = scrollerRef.current;
    if (!element) return;
    stickRef.current = true;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }

  async function loadOlder() {
    const element = scrollerRef.current;
    const oldest = messages[0];
    if (!element || !oldest || loadingOlder || !activeChannelId) return;

    setLoadingOlder(true);

    try {
      const rows = await loadMessages(activeChannelId, oldest.id);
      restoreRef.current = { height: element.scrollHeight, top: element.scrollTop };
      setMessages((current) => mergeMessages(current, rows));
      setHasMore(rows.length >= PAGE_SIZE);
      void ensurePeople(rows.map((row) => row.author_id));
    } catch (failure) {
      setChatError(friendlyError(failure));
    } finally {
      setLoadingOlder(false);
    }
  }

  function resizeComposer() {
    const element = composerRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }

  function handleDraftChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setDraft(event.target.value);
    resizeComposer();
  }

  async function submit() {
    const text = draft.trim();
    const files = pendingFiles;
    if ((!text && files.length === 0) || sendingRef.current || !activeChannelId) return;

    if (text.length > MESSAGE_MAX_LENGTH) {
      setSendError(`Messages can be up to ${MESSAGE_MAX_LENGTH} characters.`);
      return;
    }

    sendingRef.current = true;
    setSendError("");
    setDraft("");
    requestAnimationFrame(resizeComposer);
    let uploaded: ChatAttachment[] = [];

    try {
      uploaded = await uploadChatAttachments(me, { kind: "server", id: serverId }, files);
      const row = await sendMessage(activeChannelId, me, text, replyTarget?.id ?? null, uploaded);
      stickRef.current = true;
      setMessages((current) => mergeMessages(current, [row]));
      setPendingFiles([]);
      setReplyTarget(null);
    } catch (failure) {
      if (uploaded.length > 0) await removeChatAttachments(uploaded).catch(() => undefined);
      setDraft((current) => current || text);
      setSendError(friendlyError(failure));
    } finally {
      sendingRef.current = false;
      composerRef.current?.focus();
    }
  }

  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;

    // On phones and tablets Enter makes a new line; the Send button sends.
    const touchDevice = window.matchMedia("(pointer: coarse)").matches;
    if (touchDevice) return;

    event.preventDefault();
    void submit();
  }

  async function copyMessage(content: string) {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      setChatError("MIZAKI couldn't copy this message. Check your browser's clipboard permission.");
    }
  }

  async function saveEdit(message: MessageRow) {
    const text = editText.trim();
    if (!text || text === message.content) {
      setEditingId(null);
      return;
    }

    try {
      const updated = await editMessage(message.id, text);
      setMessages((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setEditingId(null);
    } catch (failure) {
      setChatError(friendlyError(failure));
    }
  }

  async function removeMessage(message: MessageRow) {
    setConfirmation({
      title: "Delete message?",
      description: "This message will be permanently removed for everyone in this channel.",
      confirmLabel: "Delete message",
      tone: "danger",
      action: async () => {
        await deleteMessage(message.id);
        setMessages((current) => current.filter((item) => item.id !== message.id));
      },
    });
  }

  const isOwner = server?.owner_id === me;
  const myMember = members.find((member) => member.user_id === me);
  const roleById = useMemo(() => new Map(roles.map((role) => [role.id, role])), [roles]);
  const memberByUser = useMemo(() => new Map(members.map((member) => [member.user_id, member])), [members]);
  const myRole = myMember?.role_id ? roleById.get(myMember.role_id) : undefined;
  const topPosition = roles.reduce((highest, role) => Math.max(highest, role.position), 0);
  const myPosition = isOwner ? Number.POSITIVE_INFINITY : (myRole?.position ?? -1);

  const can = (permission: Permission): boolean => isOwner || Boolean(myRole?.[permission]);
  const grantablePermissions = {
    can_manage_channels: isOwner || Boolean(myRole?.can_manage_channels),
    can_manage_members: isOwner || Boolean(myRole?.can_manage_members),
    can_manage_roles: isOwner || Boolean(myRole?.can_manage_roles),
    can_delete_messages: isOwner || Boolean(myRole?.can_delete_messages),
    can_manage_server: isOwner || Boolean(myRole?.can_manage_server),
  };

  const roleColorOf = (userId: string): string | undefined => {
    const roleId = memberByUser.get(userId)?.role_id;
    const role = roleId ? roleById.get(roleId) : undefined;
    return role && !role.is_default ? role.color : undefined;
  };

  const nameOf = (userId: string): string => {
    const person = people[userId];
    return person?.display_name || person?.username || "Member";
  };

  const groups = useMemo(() => groupMessages(messages), [messages]);

  const sortedMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      const aPos = a.role_id ? (roleById.get(a.role_id)?.position ?? 0) : 0;
      const bPos = b.role_id ? (roleById.get(b.role_id)?.position ?? 0) : 0;
      if (aPos !== bPos) return bPos - aPos;
      return nameOf(a.user_id).localeCompare(nameOf(b.user_id));
    });
    // nameOf reads `people`, so changes to it must re-sort the list.
  }, [members, roleById, people]);

  async function refreshMembers() {
    try {
      const rows = await listMembers(serverId);
      setMembers(rows);
      void ensurePeople(rows.map((row) => row.user_id));
    } catch (failure) {
      setChatError(friendlyError(failure));
    }
  }

  function toggleMembers() {
    const next = !membersOpen;
    setMembersOpen(next);
    setNavOpen(false);
    if (next) void refreshMembers();
  }

  async function changeRole(userId: string, roleId: string) {
    try {
      await setMemberRole(serverId, userId, roleId);
      setMembers((current) =>
        current.map((member) => (member.user_id === userId ? { ...member, role_id: roleId } : member))
      );
    } catch (failure) {
      setChatError(friendlyError(failure));
    }
  }

  async function kick(userId: string) {
    setConfirmation({
      title: `Remove ${nameOf(userId)}?`,
      description: "This member will lose access to the server. They can join again with a valid invite.",
      confirmLabel: "Remove member",
      tone: "danger",
      action: async () => {
        await removeMember(serverId, userId);
        setMembers((current) => current.filter((member) => member.user_id !== userId));
        setExpandedMember(null);
      },
    });
  }

  async function performConfirmation() {
    if (!confirmation || confirmationBusy) return;
    setConfirmationBusy(true);
    setChatError("");

    try {
      await confirmation.action();
      setConfirmation(null);
    } catch (failure) {
      setConfirmation(null);
      setChatError(friendlyError(failure));
    } finally {
      setConfirmationBusy(false);
    }
  }

  function closePanels() {
    setNavOpen(false);
    setMembersOpen(false);
  }

  // ---- Early states -------------------------------------------------------

  if (!hasSupabaseConfig || session.demo) return <Navigate to="/servers" replace />;

  if (servers === null) {
    return (
      <div className="status-inline" role="status" aria-live="polite">
        <div className="boot-spinner" aria-hidden="true" />
        <p>Opening server…</p>
      </div>
    );
  }

  if (!server) {
    return (
      <div className="status-inline">
        <span className="tile tile-xl tile-gray"><Lock size={26} /></span>
        <h1>{loadError ? "Couldn't open server" : "You're not in this server"}</h1>
        <p>{loadError || "It may be private, or you may have left. Ask for an invite, or find another server."}</p>
        <Link className="btn btn-primary btn-lg" to="/servers">
          Browse servers
        </Link>
      </div>
    );
  }

  if (channels && channels.length > 0 && !channel) {
    return <Navigate to={`/servers/${server.id}/${channels[0].id}`} replace />;
  }

  const canType = Boolean(channel);
  const overLimit = draft.length > MESSAGE_MAX_LENGTH;
  const showCounter = draft.length > MESSAGE_MAX_LENGTH - 300;
  const assignableRoles = roles.filter((role) =>
    isOwner ? role.position < topPosition : role.position < myPosition
  );

  return (
    <div className="chat-layout">
      {panelsScrimMounted && (
        <button
          className={`chat-scrim ${navOpen || membersOpen ? "" : "is-closing"}`}
          aria-label="Close panel"
          onClick={closePanels}
        />
      )}

      <nav className={`chat-nav ${navOpen ? "open" : ""}`} aria-label="Servers and channels">
        <div className="server-rail">
          <Link to="/" className="rail-item rail-home" title="Back to MIZAKI home" aria-label="Back to MIZAKI home">
            M
          </Link>
          <span className="rail-divider" aria-hidden="true" />
          {servers.map((item) => (
            <Link
              key={item.id}
              to={`/servers/${item.id}`}
              className={`rail-item ${item.id === server.id ? "active" : ""}`}
              title={item.name}
              aria-label={item.name}
              aria-current={item.id === server.id ? "page" : undefined}
            >
              <Avatar name={item.name} src={item.icon_url} size={44} square />
            </Link>
          ))}
          <Link to="/servers" className="rail-item rail-add" title="Create or join a server" aria-label="Create or join a server">
            <Plus size={20} />
          </Link>
        </div>

        <div className="channel-list">
          <header className="channel-list-head">
            <h2 title={server.name}>{server.name}</h2>
            <button className="icon-button" onClick={() => setSettingsOpen(true)} aria-label="Server settings">
              <SettingsIcon size={17} />
            </button>
          </header>

          <ul className="channel-items">
            {channels === null && [0, 1, 2].map((key) => <li key={key} className="channel-skeleton skeleton" />)}
            {(channels ?? []).map((item) => (
              <li key={item.id}>
                <Link
                  to={`/servers/${server.id}/${item.id}`}
                  className={`channel-link ${item.id === activeChannelId ? "active" : ""}`}
                  aria-current={item.id === activeChannelId ? "page" : undefined}
                  onClick={() => setNavOpen(false)}
                >
                  <Hash size={16} aria-hidden="true" />
                  <span>{item.name}</span>
                </Link>
              </li>
            ))}
          </ul>

          {can("can_manage_channels") && (
            <button className="channel-add" onClick={() => setSettingsOpen(true)}>
              <Plus size={16} /> Add channel
            </button>
          )}
        </div>
      </nav>

      <section className="chat-main" aria-label={channel ? `Channel ${channel.name}` : "Chat"}>
        <header className="chat-head">
          <button className="icon-button flat chat-nav-toggle" onClick={() => { setNavOpen(true); setMembersOpen(false); }} aria-label="Open servers and channels">
            <ChevronLeft size={24} />
          </button>
          <div className="chat-head-text">
            <h1><Hash size={17} className="chat-head-hash" aria-hidden="true" />{channel?.name ?? "No channels"}</h1>
            {channel?.topic ? <p className="chat-topic" title={channel.topic}>{channel.topic}</p> : <p className="chat-topic">{server.name}</p>}
          </div>
          <button className={`icon-button flat chat-members-toggle ${membersOpen ? "on" : ""}`} onClick={toggleMembers} aria-label="Show members" aria-pressed={membersOpen}>
            <Users size={18} />
          </button>
        </header>

        {(chatError || loadError) && (
          <div className="banner banner-error chat-alert" role="alert">
            <div>{chatError || loadError}</div>
            <button className="icon-button flat" onClick={() => { setChatError(""); setLoadError(""); }} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        )}

        <div className="chat-scroller" ref={scrollerRef} onScroll={handleScroll} role="log" aria-live="polite" aria-label="Messages">
          {hasMore && (
            <button className="load-older" onClick={() => void loadOlder()} disabled={loadingOlder}>
              {loadingOlder ? "Loading…" : "Load older messages"}
            </button>
          )}

          {loadingMessages && messages.length === 0 && (
            <div className="msg-skeletons" aria-busy="true">
              {[0, 1, 2, 3].map((key) => (
                <div key={key} className="msg-skeleton skeleton" />
              ))}
            </div>
          )}

          {!loadingMessages && messages.length === 0 && channel && (
            <div className="chat-empty">
              <Hash size={30} aria-hidden="true" />
              <h2>Welcome to #{channel.name}</h2>
              <p>This is the start of the channel. Say hello!</p>
            </div>
          )}

          {channels && channels.length === 0 && (
            <div className="chat-empty">
              <h2>This server has no channels</h2>
              <p>{can("can_manage_channels") ? "Create the first channel from the settings." : "Ask a moderator to create one."}</p>
            </div>
          )}

          {groups.map((group) => {
            const person = people[group.authorId];
            const color = roleColorOf(group.authorId);
            const authorProfileUrl = person?.username ? `/u/${encodeURIComponent(person.username)}` : null;

            return (
              <div key={group.key}>
                {group.dayLabel && (
                  <div className="day-divider">
                    <span>{group.dayLabel}</span>
                  </div>
                )}

                <article className={`msg-group ${group.authorId === me ? "mine" : ""}`}>
                  {authorProfileUrl ? (
                    <Link className="msg-profile-avatar" to={authorProfileUrl} aria-label={`View ${nameOf(group.authorId)}'s profile`}>
                      <Avatar name={nameOf(group.authorId)} src={person?.avatar_url} size={38} decoration={person?.decoration_id} />
                    </Link>
                  ) : (
                    <Avatar name={nameOf(group.authorId)} src={person?.avatar_url} size={38} decoration={person?.decoration_id} />
                  )}
                  <div className="msg-body">
                    <header className="msg-meta">
                      {authorProfileUrl ? (
                        <Link className="msg-author-link" to={authorProfileUrl}>
                          <strong style={color ? { color } : undefined}>{nameOf(group.authorId)}</strong>
                        </Link>
                      ) : (
                        <strong style={color ? { color } : undefined}>{nameOf(group.authorId)}</strong>
                      )}
                      <time dateTime={group.messages[0].created_at}>{formatClock(group.messages[0].created_at)}</time>
                    </header>

                    {group.messages.map((message) => {
                      const mine = message.author_id === me;
                      const canDelete = mine || can("can_delete_messages");
                      const editing = editingId === message.id;
                      const repliedTo = message.reply_to === null
                        ? null
                        : messages.find((item) => item.id === message.reply_to);
                      const actions: MessageAction[] = [
                        {
                          id: "reply",
                          label: "Reply",
                          icon: <Reply size={16} />,
                          onSelect: () => {
                            setReplyTarget(message);
                            composerRef.current?.focus();
                          },
                        },
                        {
                          id: "copy",
                          label: "Copy message",
                          icon: <Copy size={16} />,
                          onSelect: () => void copyMessage(message.content),
                        },
                        {
                          id: "react",
                          label: "More reactions",
                          icon: <SmilePlus size={16} />,
                          onSelect: () => setReactionPickerMessageId(message.id),
                        },
                        ...(mine ? [{
                          id: "edit",
                          label: "Edit message",
                          icon: <Pencil size={16} />,
                          onSelect: () => {
                            setEditingId(message.id);
                            setEditText(message.content);
                          },
                        }] : []),
                        ...(canDelete ? [{
                          id: "delete",
                          label: "Delete message",
                          icon: <Trash2 size={16} />,
                          danger: true,
                          onSelect: () => void removeMessage(message),
                        }] : []),
                      ];

                      return (
                        <MessageInteractions
                          key={message.id}
                          id={`server-message-${message.id}`}
                          className="msg-line"
                          actions={actions}
                          onReact={(emoji) => void reactToMessage(message.id, emoji)}
                        >
                          {message.reply_to !== null && (
                            <button
                              type="button"
                              className="message-reply-preview"
                              onClick={() => document.getElementById(`server-message-${message.reply_to}`)
                                ?.scrollIntoView({ behavior: "smooth", block: "center" })}
                            >
                              <strong>{repliedTo ? nameOf(repliedTo.author_id) : "Original message"}</strong>
                              <span>{repliedTo?.content || (repliedTo?.attachments?.length ? "Attachment" : "This message is outside the loaded history.")}</span>
                            </button>
                          )}

                          {editing ? (
                            <form
                              className="edit-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void saveEdit(message);
                              }}
                            >
                              <textarea
                                className="text-input edit-input"
                                value={editText}
                                onChange={(event) => setEditText(event.target.value)}
                                maxLength={MESSAGE_MAX_LENGTH}
                                rows={2}
                                autoFocus
                                aria-label="Edit message"
                                onKeyDown={(event) => {
                                  if (event.key === "Escape") setEditingId(null);
                                  if (event.key === "Enter" && !event.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
                                    event.preventDefault();
                                    void saveEdit(message);
                                  }
                                }}
                              />
                              <div className="edit-actions">
                                <button type="button" className="btn btn-gray btn-sm" onClick={() => setEditingId(null)}>
                                  Cancel
                                </button>
                                <button type="submit" className="btn btn-primary btn-sm">
                                  Save
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              {message.content.trim() && (
                                <div className="msg-text">
                                  <SmartMessageContent content={message.content} />
                                  {message.edited_at && <small className="msg-edited"> (edited)</small>}
                                </div>
                              )}
                              <MessageAttachments attachments={message.attachments} />
                            </>
                          )}

                          {!editing && (
                            <div className="msg-reactions" onClick={(event) => event.stopPropagation()}>
                              {(reactionSummary.get(message.id) ?? []).map((reaction) => {
                                const selected = reaction.userIds.includes(me);
                                return (
                                  <button
                                    key={reaction.emoji}
                                    type="button"
                                    className={`msg-reaction ${selected ? "selected" : ""}`}
                                    aria-label={`${reaction.emoji} reaction, ${reaction.userIds.length} people`}
                                    aria-pressed={selected}
                                    disabled={reactionBusy.has(`${message.id}:${reaction.emoji}`)}
                                    onClick={() => void reactToMessage(message.id, reaction.emoji)}
                                  >
                                    <span>{reaction.emoji}</span>
                                    <small>{reaction.userIds.length}</small>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </MessageInteractions>
                      );
                    })}
                  </div>
                </article>
              </div>
            );
          })}
        </div>

        {showJump && (
          <button className="jump-button" onClick={jumpToLatest}>
            <ArrowDown size={15} /> Latest messages
          </button>
        )}

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {sendError && (
            <div className="composer-error" role="alert">
              {sendError}
            </div>
          )}
          <ChatAttachmentPicker
            files={pendingFiles}
            onChange={setPendingFiles}
            onError={setSendError}
            disabled={!canType || sendingRef.current}
          />
          {replyTarget && (
            <div className="message-reply-composer">
              <div className="message-reply-composer-copy">
                <strong>Replying to {nameOf(replyTarget.author_id)}</strong>
                <span>{replyTarget.content || (replyTarget.attachments?.length ? "Attachment" : "")}</span>
              </div>
              <button type="button" aria-label="Cancel reply" onClick={() => setReplyTarget(null)}>
                <X size={16} />
              </button>
            </div>
          )}
          <div className="composer-row">
            <textarea
              ref={composerRef}
              className="composer-input"
              value={draft}
              onChange={handleDraftChange}
              onKeyDown={handleComposerKey}
              onPaste={(event) => {
                const files = clipboardChatFiles(event.clipboardData);
                if (files.length === 0) return;
                event.preventDefault();
                try {
                  setPendingFiles(mergeChatFiles(pendingFiles, files));
                  setSendError("");
                } catch (failure) {
                  setSendError(friendlyError(failure));
                }
              }}
              placeholder={channel ? `Message #${channel.name}` : "No channel selected"}
              aria-label="Message"
              rows={1}
              disabled={!canType}
              enterKeyHint="send"
            />
            <button className={`send-button ${draft.trim() || pendingFiles.length ? "ready" : ""}`} type="submit" aria-label="Send message" disabled={!canType || (!draft.trim() && pendingFiles.length === 0) || overLimit}>
              <ArrowUp size={20} strokeWidth={2.6} />
            </button>
          </div>
          {showCounter && (
            <div className={`composer-count ${overLimit ? "over" : ""}`} aria-live="polite">
              {draft.length}/{MESSAGE_MAX_LENGTH}
            </div>
          )}
        </form>
      </section>

      <aside className={`chat-members ${membersOpen ? "open" : ""}`} aria-label="Members">
        <header className="members-head">
          <h2>Members <span>{members.length}</span></h2>
          <button className="icon-button flat members-close" onClick={() => setMembersOpen(false)} aria-label="Close members">
            <X size={18} />
          </button>
        </header>

        <ul className="member-list">
          {sortedMembers.map((member) => {
            const role = member.role_id ? roleById.get(member.role_id) : undefined;
            const person = people[member.user_id];
            const targetPosition = role?.position ?? 0;
            const isServerOwner = member.user_id === server.owner_id;
            const reachable = !isServerOwner && member.user_id !== me && (isOwner || targetPosition < myPosition);
            const canAssign = can("can_manage_roles") && reachable && assignableRoles.length > 0;
            const canKick = can("can_manage_members") && reachable;
            const expandable = canAssign || canKick;
            const expanded = expandedMember === member.user_id;
            const profileUrl = person?.username ? `/u/${encodeURIComponent(person.username)}` : null;
            const rowContent = (
              <>
                <Avatar name={nameOf(member.user_id)} src={person?.avatar_url} size={32} decoration={person?.decoration_id} />
                <span className="member-name">
                  <b style={role && !role.is_default ? { color: role.color } : undefined}>{nameOf(member.user_id)}</b>
                  <small>{isServerOwner ? "Owner" : (role?.name ?? "Member")}</small>
                </span>
              </>
            );

            return (
              <li key={member.user_id} className="member-item">
                <div className={`member-row ${expanded ? "expanded" : ""}`}>
                  {profileUrl ? (
                    <Link className="member-profile-link" to={profileUrl} aria-label={`View ${nameOf(member.user_id)}'s profile`}>
                      {rowContent}
                    </Link>
                  ) : (
                    <div className="member-profile-link">{rowContent}</div>
                  )}
                  {expandable && (
                    <button type="button" className="member-manage-toggle"
                      onClick={() => setExpandedMember(expanded ? null : member.user_id)}
                      aria-expanded={expanded} aria-label={`Manage ${nameOf(member.user_id)}`}>
                      <ChevronDown size={16} />
                    </button>
                  )}
                </div>

                {expanded && (
                  <div className="member-tools">
                    {canAssign && (
                      <label>
                        <span>Role</span>
                        <MenuSelect
                          label="Member role"
                          value={member.role_id ?? ""}
                          options={assignableRoles.map((option) => ({ value: option.id, label: option.name }))}
                          onChange={(value) => void changeRole(member.user_id, value)}
                        />
                      </label>
                    )}
                    {canKick && (
                      <button className="btn btn-danger btn-sm" onClick={() => void kick(member.user_id)}>
                        <UserMinus size={14} /> Remove
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </aside>

      {reactionPickerMessageId !== null && (
        <EmojiPicker onClose={() => setReactionPickerMessageId(null)} onSelect={selectReaction} />
      )}

      {confirmation && (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          tone={confirmation.tone}
          busy={confirmationBusy}
          onCancel={() => { if (!confirmationBusy) setConfirmation(null); }}
          onConfirm={() => void performConfirmation()}
        />
      )}

      {settingsOpen && (
        <ServerSettings
          server={server}
          channels={channels ?? []}
          roles={roles}
          meId={me}
          isOwner={isOwner}
          myRolePosition={myPosition}
          canManageServer={can("can_manage_server")}
          canManageChannels={can("can_manage_channels")}
          canManageRoles={can("can_manage_roles")}
          grantablePermissions={grantablePermissions}
          onClose={() => setSettingsOpen(false)}
          onServerUpdated={(updated) =>
            setServers((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)))
          }
          onChannelsChanged={() => void loadServerData()}
          onRolesChanged={() => void loadServerData()}
          onLeft={() => {
            setSettingsOpen(false);
            void refreshServers().then(() => navigate("/servers"));
          }}
        />
      )}
    </div>
  );
}
