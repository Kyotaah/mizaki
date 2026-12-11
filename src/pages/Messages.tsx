import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Copy, Mail, Pencil, Plus, Reply, Send, SmilePlus, Trash2, X } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import {
  deleteDMMessage, editDMMessage, friendlyError, listDMThreads, loadDMMessages, loadDMReactions,
  sendDMMessage, startDirectMessage, subscribeToDM, subscribeToDMReactions, toggleDMMessageReaction,
  uploadChatAttachments, removeChatAttachments, mergeChatFiles, clipboardChatFiles,
  type ChatAttachment, type DMMessageRow, type DMReactionRow, type DMThread, type PersonRow,
} from "../lib/chat";
import { Avatar } from "../components/Avatar";
import { PageHeader } from "../components/PageHeader";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmojiPicker } from "../components/EmojiPicker";
import { MessageInteractions, type MessageAction } from "../components/MessageInteractions";
import { SmartMessageContent } from "../components/SmartMessageContent";
import { ChatAttachmentPicker } from "../components/ChatAttachmentPicker";
import { MessageAttachments } from "../components/MessageAttachments";
import { QuickProfilePreview } from "../components/QuickProfilePreview";
import { useUnread } from "../lib/unread";
import { badgeLabel, dayLabel, startsNewDay, threadPreview, threadTime, unreadSpeech } from "../lib/inbox";
import { StatusDot, WithStatus } from "../components/StatusDot";
import { typingLabel, statusLabel } from "../lib/discord";
import { peerSeenAt, subscribeToPeerSeen } from "../lib/social";
import { useTyping } from "../lib/live";
import { usePresence } from "../lib/presence";
import "./messages.css";

export function Messages({ session }: { session: AppSession }) {
  const navigate = useNavigate();
  const { conversationId = "" } = useParams<{ conversationId: string }>();
  const [threads, setThreads] = useState<DMThread[]>([]);
  const [messages, setMessages] = useState<DMMessageRow[]>([]);
  const [reactions, setReactions] = useState<DMReactionRow[]>([]);
  const [reactionBusy, setReactionBusy] = useState<Set<string>>(() => new Set());
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<number | null>(null);
  const [replyTarget, setReplyTarget] = useState<DMMessageRow | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DMMessageRow | null>(null);
  const [messageBusy, setMessageBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [profilePreview, setProfilePreview] = useState<PersonRow | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const loadedConversationRef = useRef<string | null>(null);
  const stickToBottomRef = useRef(true);
  const me = session.user.id;
  const { byConversation: unreadByThread, markRead } = useUnread();
  const active = threads.find((thread) => thread.id === conversationId) ?? null;
  const presence = usePresence();
  const { typers, notifyTyping, stopTyping } = useTyping(conversationId ?? null, me);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  const statusOf = (person: PersonRow) => presence.statusOf(person.id, person.status);

  // "Seen": when the other person last opened this chat. Only shown while both sides have receipts on.
  const latestMine = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].author_id === me) return messages[index];
    }
    return null;
  }, [messages, me]);
  const latestMineId = latestMine?.id ?? 0;
  useEffect(() => {
    setSeenAt(null);
    if (!conversationId || !hasSupabaseConfig || session.demo) return;
    let cancelled = false;
    const load = () => {
      peerSeenAt(conversationId).then((value) => { if (!cancelled) setSeenAt(value); }).catch(() => undefined);
    };
    load();
    const unsubscribe = subscribeToPeerSeen(conversationId, load);
    const timer = window.setInterval(load, 20_000);
    return () => { cancelled = true; unsubscribe(); window.clearInterval(timer); };
  }, [conversationId, latestMineId, session.demo, presence.mine?.read_receipts]);

  const refreshThreads = useCallback(async () => {
    try {
      setThreads(await listDMThreads(me));
      setError("");
    } catch (failure) {
      setError(friendlyError(failure));
    }
  }, [me]);

  useEffect(() => {
    if (session.demo || !hasSupabaseConfig) return;
    const refreshVisibleInbox = () => {
      if (document.visibilityState === "visible") void refreshThreads();
    };
    refreshVisibleInbox();
    const interval = window.setInterval(refreshVisibleInbox, 12000);
    document.addEventListener("visibilitychange", refreshVisibleInbox);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshVisibleInbox);
    };
  }, [refreshThreads, session.demo]);

  useEffect(() => {
    loadedConversationRef.current = null;
    if (!conversationId) {
      setMessages([]);
      setReactions([]);
      setReplyTarget(null);
      setPendingFiles([]);
      setEditingId(null);
      setDeleteTarget(null);
      setReactionPickerMessageId(null);
      return;
    }
    let cancelled = false;
    setReplyTarget(null);
    setPendingFiles([]);
    setEditingId(null);
    setDeleteTarget(null);
    setReactionPickerMessageId(null);
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void loadDMMessages(conversationId).then((rows) => {
        if (cancelled) return;
        setMessages((current) => {
          const unchanged = current.length === rows.length
            && current.every((item, index) => {
              const next = rows[index];
              return item.id === next?.id
                && item.content === next.content
                && item.edited_at === next.edited_at
                && item.reply_to === next.reply_to
                && JSON.stringify(item.attachments ?? []) === JSON.stringify(next.attachments ?? []);
            });
          return unchanged ? current : rows;
        });
        loadedConversationRef.current = conversationId;
        requestAnimationFrame(() => {
          const element = scrollRef.current;
          if (element && loadedConversationRef.current === conversationId) {
            element.scrollTop = element.scrollHeight;
            stickToBottomRef.current = true;
          }
        });
      }).catch((failure) => {
        if (!cancelled) setError(friendlyError(failure));
      });
    };
    refresh();
    // Realtime is the fast path; polling keeps DMs current if a socket drops
    // or the browser suspends its connection in the background.
    const interval = window.setInterval(refresh, 4000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        refresh();
        void refreshThreads();
      }
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const unsubscribe = subscribeToDM(conversationId, (message) => {
      if (cancelled) return;
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
      void refreshThreads();
    });
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      unsubscribe();
    };
  }, [conversationId, refreshThreads]);

  // Mark the active conversation read once its current messages are loaded and visible.
  const latestMessageId = messages.length ? messages[messages.length - 1].id : 0;
  useEffect(() => {
    if (!conversationId || latestMessageId === 0 || messages[0]?.conversation_id !== conversationId) return;
    const mark = () => { if (document.visibilityState === "visible") markRead(conversationId); };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [conversationId, latestMessageId, markRead]);

  useEffect(() => {
    if (!conversationId) {
      setReactions([]);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void loadDMReactions(conversationId)
        .then((rows) => { if (!cancelled) setReactions(rows); })
        .catch((failure) => { if (!cancelled) setError(friendlyError(failure)); });
    };
    refresh();
    const unsubscribe = subscribeToDMReactions(conversationId, refresh);
    const interval = window.setInterval(refresh, 12000);
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      unsubscribe();
    };
  }, [conversationId]);

  const reactionSummary = useMemo(() => {
    const grouped = new Map<number, { emoji: string; userIds: string[] }[]>();
    for (const reaction of reactions) {
      const entries = grouped.get(reaction.message_id) ?? [];
      const existing = entries.find((entry) => entry.emoji === reaction.emoji);
      if (existing) {
        if (!existing.userIds.includes(reaction.user_id)) existing.userIds.push(reaction.user_id);
      } else {
        entries.push({ emoji: reaction.emoji, userIds: [reaction.user_id] });
      }
      grouped.set(reaction.message_id, entries);
    }
    return grouped;
  }, [reactions]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || loadedConversationRef.current !== conversationId) return;
    if (!stickToBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      if (stickToBottomRef.current && scrollRef.current === element) {
        element.scrollTop = element.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, conversationId, active]);

  async function beginDM(event: FormEvent) {
    event.preventDefault();
    if (busy || !username.trim()) return;
    setBusy(true);
    setError("");
    try {
      const id = await startDirectMessage(username);
      setUsername("");
      await refreshThreads();
      navigate("/messages/" + id);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    const files = pendingFiles;
    if ((!content && files.length === 0) || !conversationId || busy || content.length > 2000) return;
    setBusy(true);
    setDraft("");
    stopTyping();
    let uploaded: ChatAttachment[] = [];
    try {
      uploaded = await uploadChatAttachments(me, { kind: "dm", id: conversationId }, files);
      const message = await sendDMMessage(conversationId, me, content, replyTarget?.id ?? null, uploaded);
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
      setPendingFiles([]);
      setReplyTarget(null);
      void refreshThreads();
    } catch (failure) {
      if (uploaded.length > 0) await removeChatAttachments(uploaded).catch(() => undefined);
      setDraft(content);
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  async function reactToMessage(messageId: number, emoji: string) {
    const key = `${messageId}:${emoji}`;
    if (reactionBusy.has(key)) return;
    setReactionBusy((current) => new Set(current).add(key));
    try {
      await toggleDMMessageReaction(messageId, emoji);
      setReactions(await loadDMReactions(conversationId));
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setReactionBusy((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  async function copyMessage(content: string) {
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      setError("MIZAKI couldn't copy this message. Check your browser's clipboard permission.");
    }
  }

  async function saveEdit(message: DMMessageRow) {
    const content = editText.trim();
    if (!content || content === message.content) {
      setEditingId(null);
      return;
    }
    setMessageBusy(true);
    try {
      const updated = await editDMMessage(message.id, content);
      setMessages((current) => current.map((item) => item.id === updated.id ? updated : item));
      setEditingId(null);
      setError("");
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setMessageBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || messageBusy) return;
    const id = deleteTarget.id;
    setMessageBusy(true);
    try {
      await deleteDMMessage(id);
      setMessages((current) => current.filter((item) => item.id !== id));
      setDeleteTarget(null);
      setError("");
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setMessageBusy(false);
    }
  }

  if (session.demo || !hasSupabaseConfig) {
    return <div className="messages-page"><PageHeader title="Messages" /><div className="empty"><Mail size={28} /><b>Direct messages need a real account</b><span>Sign in to privately message other MIZAKI members.</span></div></div>;
  }

  return (
    <div className="messages-page">
      <PageHeader title="Messages" subtitle="Private conversations with other MIZAKI members." />
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      <div className="dm-layout">
        <aside className={"dm-sidebar " + (conversationId ? "dm-sidebar-hidden" : "")}>
          <form className="dm-new" onSubmit={beginDM}>
            <input value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Start a DM with @username" aria-label="MIZAKI username" autoCapitalize="none" autoCorrect="off" />
            <button className="btn btn-primary btn-sm" type="submit" disabled={busy || !username.trim()} aria-label="Start direct message"><Plus size={16} /></button>
          </form>
          <h2>Conversations</h2>
          {threads.length === 0 ? <p className="dm-muted">No conversations yet. Start one above.</p> : (
            <div className="dm-thread-list">
              {threads.map((thread) => (
                <div key={thread.id} className={"dm-thread " + (thread.id === conversationId ? "active" : "")}>
                  <button type="button" className="dm-thread-avatar" onClick={() => setProfilePreview(thread.person)}
                    aria-label={`Preview ${thread.person.display_name || thread.person.username}'s profile`}>
                    <WithStatus status={statusOf(thread.person)} size={12}>
                      <Avatar name={thread.person.display_name || thread.person.username} src={thread.person.avatar_url}
                        size={42} decoration={thread.person.decoration_id} />
                    </WithStatus>
                  </button>
                  <Link className={"dm-thread-conversation " + (unreadByThread[thread.id] ? "unread" : "")} to={"/messages/" + thread.id}
                    aria-label={unreadByThread[thread.id] ? `${thread.person.display_name || thread.person.username}, ${unreadSpeech(unreadByThread[thread.id])}` : undefined}>
                    <span className="dm-thread-top"><b>{thread.person.display_name || thread.person.username}</b><time dateTime={thread.latest_message?.created_at}>{threadTime(thread.latest_message?.created_at)}</time></span>
                    <span className="dm-thread-bottom"><small>{thread.latest_message?.content ? threadPreview(thread.latest_message, me) : (thread.latest_message?.attachments?.length ? `${thread.latest_message.attachments.length} attachment${thread.latest_message.attachments.length === 1 ? "" : "s"}` : "Start a conversation")}</small>
                      {unreadByThread[thread.id] > 0 && <span className="dm-unread" aria-hidden="true">{badgeLabel(unreadByThread[thread.id])}</span>}
                    </span>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </aside>
        <section className={"dm-chat " + (conversationId ? "dm-chat-active" : "")}>
          {!active ? (
            <div className="dm-welcome"><Mail size={34} /><h2>Your messages</h2><p>Choose a conversation or start a new one.</p></div>
          ) : (
            <>
              <header className="dm-head">
                <Link to="/messages" className="dm-back" aria-label="Back to conversations"><ArrowLeft size={19} /></Link>
                <button type="button" className="dm-head-profile" onClick={() => setProfilePreview(active.person)}
                  aria-label={`Preview ${active.person.display_name || active.person.username}'s profile`}>
                  <WithStatus status={statusOf(active.person)} size={11}>
                    <Avatar name={active.person.display_name || active.person.username} src={active.person.avatar_url}
                      size={38} decoration={active.person.decoration_id} />
                  </WithStatus>
                  <span>
                    <b>{active.person.display_name || active.person.username}</b>
                    <small className="dm-status-line">
                      <StatusDot status={statusOf(active.person)} size={9} label={false} />
                      {active.person.custom_status && statusOf(active.person) !== "offline"
                        ? active.person.custom_status
                        : statusLabel(statusOf(active.person))}
                    </small>
                  </span>
                </button>
              </header>
              <div
                className="dm-message-list"
                ref={scrollRef}
                role="log"
                aria-live="polite"
                onScroll={(event) => {
                  const element = event.currentTarget;
                  stickToBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 96;
                }}
              >
                {messages.length === 0 ? <div className="dm-welcome"><Mail size={28} /><p>Say hello to @{active.person.username}.</p></div> : messages.map((message, index) => {
                  const newDay = startsNewDay(index === 0 ? null : messages[index - 1].created_at, message.created_at);
                  const mine = message.author_id === me;
                  const editing = editingId === message.id;
                  const repliedTo = message.reply_to === null
                    ? null
                    : messages.find((item) => item.id === message.reply_to);
                  const actions: MessageAction[] = [
                    {
                      id: "reply",
                      label: "Reply",
                      icon: <Reply size={16} />,
                      onSelect: () => setReplyTarget(message),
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
                    }, {
                      id: "delete",
                      label: "Delete message",
                      icon: <Trash2 size={16} />,
                      danger: true,
                      onSelect: () => setDeleteTarget(message),
                    }] : []),
                  ];

                  return (
                    <Fragment key={message.id}>
                    {newDay && <div className="dm-day" role="separator"><span>{dayLabel(message.created_at)}</span></div>}
                    <MessageInteractions
                      id={`dm-message-${message.id}`}
                      className={`dm-message ${mine ? "mine" : ""}`}
                      actions={actions}
                      onReact={(emoji) => void reactToMessage(message.id, emoji)}
                    >
                      {message.reply_to !== null && (
                        <button
                          type="button"
                          className="message-reply-preview"
                          onClick={() => document.getElementById(`dm-message-${message.reply_to}`)
                            ?.scrollIntoView({ behavior: "smooth", block: "center" })}
                        >
                          <strong>{repliedTo ? (repliedTo.author_id === me ? "You" : active.person.display_name || active.person.username) : "Original message"}</strong>
                          <span>{repliedTo?.content || (repliedTo?.attachments?.length ? "Attachment" : "This message is outside the loaded history.")}</span>
                        </button>
                      )}

                      {editing ? (
                        <form className="dm-edit-form" onSubmit={(event) => {
                          event.preventDefault();
                          void saveEdit(message);
                        }}>
                          <textarea
                            className="text-input edit-input"
                            value={editText}
                            onChange={(event) => setEditText(event.target.value)}
                            maxLength={2000}
                            rows={2}
                            autoFocus
                            aria-label="Edit direct message"
                            onKeyDown={(event) => {
                              if (event.key === "Escape") setEditingId(null);
                              if (event.key === "Enter" && !event.shiftKey && !window.matchMedia("(pointer: coarse)").matches) {
                                event.preventDefault();
                                void saveEdit(message);
                              }
                            }}
                          />
                          <div className="edit-actions">
                            <button type="button" className="btn btn-gray btn-sm" onClick={() => setEditingId(null)}>Cancel</button>
                            <button type="submit" className="btn btn-primary btn-sm" disabled={messageBusy}>Save</button>
                          </div>
                        </form>
                      ) : (
                        <>
                          {message.content.trim() && (
                            <div className="dm-message-text"><SmartMessageContent content={message.content} />{message.edited_at && <small className="msg-edited"> (edited)</small>}</div>
                          )}
                          <MessageAttachments attachments={message.attachments} />
                        </>
                      )}

                      {!editing && (
                        <div className="message-reactions" onClick={(event) => event.stopPropagation()}>
                          {(reactionSummary.get(message.id) ?? []).map((reaction) => {
                            const selected = reaction.userIds.includes(me);
                            return (
                              <button
                                key={reaction.emoji}
                                type="button"
                                className={`message-reaction ${selected ? "selected" : ""}`}
                                aria-label={`${reaction.emoji} reaction, ${reaction.userIds.length} people`}
                                aria-pressed={selected}
                                disabled={reactionBusy.has(`${message.id}:${reaction.emoji}`)}
                                onClick={() => void reactToMessage(message.id, reaction.emoji)}
                              >
                                <span>{reaction.emoji}</span><small>{reaction.userIds.length}</small>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <time>{new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(message.created_at))}</time>
                    </MessageInteractions>
                    </Fragment>
                  );
                })}
                {latestMine && messages[messages.length - 1]?.author_id === me && seenAt && Date.parse(seenAt) >= Date.parse(latestMine.created_at) && (
                  <div className="dm-seen" role="status">Seen {new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(seenAt))}</div>
                )}
              </div>
              <form className="dm-composer" onSubmit={send}>
                {typers.length > 0 && (
                  <div className="typing-line" aria-live="polite">
                    <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span>{typingLabel([active.person.display_name || active.person.username])}</span>
                  </div>
                )}
                {replyTarget && (
                  <div className="message-reply-composer">
                    <div className="message-reply-composer-copy">
                      <strong>Replying to {replyTarget.author_id === me ? "yourself" : active.person.display_name || active.person.username}</strong>
                      <span>{replyTarget.content || (replyTarget.attachments?.length ? "Attachment" : "")}</span>
                    </div>
                    <button type="button" aria-label="Cancel reply" onClick={() => setReplyTarget(null)}><X size={16} /></button>
                  </div>
                )}
                <ChatAttachmentPicker
                  files={pendingFiles}
                  onChange={setPendingFiles}
                  onError={setError}
                  disabled={busy}
                />
                <div className="dm-composer-row">
                  <input
                    value={draft}
                    onChange={(event) => { setDraft(event.target.value); if (event.target.value.trim()) notifyTyping(); }}
                    onPaste={(event) => {
                      const files = clipboardChatFiles(event.clipboardData);
                      if (files.length === 0) return;
                      event.preventDefault();
                      try {
                        setPendingFiles(mergeChatFiles(pendingFiles, files));
                        setError("");
                      } catch (failure) {
                        setError(friendlyError(failure));
                      }
                    }}
                    placeholder={"Message @" + active.person.username}
                    maxLength={2000}
                    aria-label="Direct message"
                    enterKeyHint="send"
                    autoComplete="off"
                  />
                  <button type="submit" className="btn btn-primary dm-send-button" disabled={busy || (!draft.trim() && pendingFiles.length === 0)} aria-label="Send message" title="Send message">
                    <Send size={19} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
      <QuickProfilePreview person={profilePreview} onClose={() => setProfilePreview(null)} />

      {reactionPickerMessageId !== null && (
        <EmojiPicker
          onClose={() => setReactionPickerMessageId(null)}
          onSelect={(emoji) => void reactToMessage(reactionPickerMessageId, emoji)}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete direct message?"
          description="This message will be permanently removed from this private conversation."
          confirmLabel="Delete message"
          tone="danger"
          busy={messageBusy}
          onCancel={() => { if (!messageBusy) setDeleteTarget(null); }}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
