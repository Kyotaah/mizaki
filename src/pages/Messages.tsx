import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Mail, Plus, Send } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import {
  friendlyError, listDMThreads, loadDMMessages, sendDMMessage, startDirectMessage, subscribeToDM,
  type DMMessageRow, type DMThread,
} from "../lib/chat";
import { Avatar } from "../components/Avatar";
import { PageHeader } from "../components/PageHeader";
import "./messages.css";

export function Messages({ session }: { session: AppSession }) {
  const navigate = useNavigate();
  const { conversationId = "" } = useParams<{ conversationId: string }>();
  const [threads, setThreads] = useState<DMThread[]>([]);
  const [messages, setMessages] = useState<DMMessageRow[]>([]);
  const [username, setUsername] = useState("");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const me = session.user.id;
  const active = threads.find((thread) => thread.id === conversationId) ?? null;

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
    if (!conversationId) { setMessages([]); return; }
    let cancelled = false;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      void loadDMMessages(conversationId).then((rows) => {
        if (cancelled) return;
        setMessages((current) => {
          const unchanged = current.length === rows.length
            && current.every((item, index) => item.id === rows[index]?.id);
          return unchanged ? current : rows;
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

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages]);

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
    if (!content || !conversationId || busy || content.length > 2000) return;
    setBusy(true);
    setDraft("");
    try {
      const message = await sendDMMessage(conversationId, me, content);
      setMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]);
      void refreshThreads();
    } catch (failure) {
      setDraft(content);
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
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
                  <Link className="dm-thread-avatar" to={`/u/${encodeURIComponent(thread.person.username)}`}
                    aria-label={`View ${thread.person.display_name || thread.person.username}'s profile`}>
                    <Avatar name={thread.person.display_name || thread.person.username} src={thread.person.avatar_url}
                      size={42} decoration={thread.person.decoration_id} />
                  </Link>
                  <Link className="dm-thread-conversation" to={"/messages/" + thread.id}>
                    <b>{thread.person.display_name || thread.person.username}</b>
                    <small>{thread.latest_message?.content ?? "Start a conversation"}</small>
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
                <Link className="dm-head-profile" to={`/u/${encodeURIComponent(active.person.username)}`}>
                  <Avatar name={active.person.display_name || active.person.username} src={active.person.avatar_url}
                    size={38} decoration={active.person.decoration_id} />
                  <span><b>{active.person.display_name || active.person.username}</b><small>@{active.person.username}</small></span>
                </Link>
              </header>
              <div className="dm-message-list" ref={scrollRef} role="log" aria-live="polite">
                {messages.length === 0 ? <div className="dm-welcome"><Mail size={28} /><p>Say hello to @{active.person.username}.</p></div> : messages.map((message) => (
                  <div key={message.id} className={"dm-message " + (message.author_id === me ? "mine" : "")}>
                    <p>{message.content}</p>
                    <time>{new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(message.created_at))}</time>
                  </div>
                ))}
              </div>
              <form className="dm-composer" onSubmit={send}>
                <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={"Message @" + active.person.username} maxLength={2000} aria-label="Direct message" enterKeyHint="send" autoComplete="off" />
                <button type="submit" className="btn btn-primary dm-send-button" disabled={busy || !draft.trim()} aria-label="Send message" title="Send message"><Send size={19} strokeWidth={2.4} aria-hidden="true" /></button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
