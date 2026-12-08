import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, Clock3, MessageCircle, Search, UserPlus, UserRoundMinus, Users, X } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { startDirectMessage } from "../lib/chat";
import { useUnread } from "../lib/unread";
import { Avatar } from "../components/Avatar";
import { PageHeader } from "../components/PageHeader";
import {
  acceptFriendRequest, friendError, listFriendships, removeFriendship, searchMembers,
  sendFriendRequest, type FriendPerson, type Friendship,
} from "../lib/friends";
import "./friends.css";

export function Friends({ session }: { session: AppSession }) {
  const navigate = useNavigate();
  const userId = session.user.id;
  const { refresh: refreshInbox } = useUnread();
  const [relationships, setRelationships] = useState<Friendship[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FriendPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [confirmRemove, setConfirmRemove] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    if (!supabase || session.demo) {
      setRelationships([]);
      setLoading(false);
      return;
    }
    try {
      setRelationships(await listFriendships(userId));
      setError("");
    } catch (failure) {
      setError(friendError(failure));
    } finally {
      setLoading(false);
    }
  }, [session.demo, userId]);

  useEffect(() => {
    void refresh();
    if (session.demo || !supabase) return;
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const interval = window.setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh, session.demo]);

  const friends = useMemo(() => relationships.filter((item) => item.status === "accepted"), [relationships]);
  const incoming = useMemo(() => relationships.filter((item) => item.status === "pending" && item.addressee_id === userId), [relationships, userId]);
  const outgoing = useMemo(() => relationships.filter((item) => item.status === "pending" && item.requester_id === userId), [relationships, userId]);
  const relationshipByPerson = useMemo(() => new Map(relationships.map((item) => [
    item.requester_id === userId ? item.addressee_id : item.requester_id, item,
  ])), [relationships, userId]);

  async function search(event: FormEvent) {
    event.preventDefault();
    if (searching || query.trim().replace(/^@+/, "").length < 2) return;
    setSearching(true);
    setError("");
    setNotice("");
    try {
      setResults(await searchMembers(query, userId));
      setHasSearched(true);
    } catch (failure) {
      setError(friendError(failure));
    } finally {
      setSearching(false);
    }
  }

  async function perform(id: string, action: () => Promise<void>, message: string) {
    if (busyId) return;
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      refreshInbox();
      setNotice(message);
      setConfirmRemove("");
    } catch (failure) {
      setError(friendError(failure));
    } finally {
      setBusyId("");
    }
  }

  async function message(person: FriendPerson) {
    setBusyId(person.id);
    setError("");
    try {
      const conversationId = await startDirectMessage(person.username);
      navigate(`/messages/${conversationId}`);
    } catch (failure) {
      setError(friendError(failure));
      setBusyId("");
    }
  }

  return (
    <div className="friends-page">
      <PageHeader title="Friends" subtitle="Find your people, manage requests and jump into a conversation." />
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {notice && <div className="banner friends-notice" role="status">{notice}</div>}

      <section className="friends-search-panel" aria-labelledby="friends-search-title">
        <div className="friends-panel-heading">
          <span className="tile tile-indigo tile-lg"><UserPlus size={19} /></span>
          <div><h2 id="friends-search-title">Find people</h2><p>Search MIZAKI usernames to send a friend request.</p></div>
        </div>
        <form className="friends-search" onSubmit={search}>
          <label className="sr-only" htmlFor="friend-search">Search usernames</label>
          <Search size={18} aria-hidden="true" />
          <input id="friend-search" value={query} placeholder="Search by username…" autoCapitalize="none" autoCorrect="off" maxLength={24} disabled={session.demo || !supabase} onChange={(event) => { setQuery(event.target.value); setHasSearched(false); setResults([]); }} />
          <button className="btn btn-primary btn-sm" type="submit" disabled={session.demo || !supabase || searching || query.trim().replace(/^@+/, "").length < 2}>
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {results.length > 0 && (
          <div className="friends-results" aria-label="Search results">
            {results.map((person) => {
              const relationship = relationshipByPerson.get(person.id);
              return (
                <div className="friend-row" key={person.id}>
                  <Link className="friend-person" to={`/u/${encodeURIComponent(person.username)}`}>
                    <Avatar name={person.display_name || person.username} src={person.avatar_url} size={42} />
                    <span><b>{person.display_name || person.username}</b><small>@{person.username}</small></span>
                  </Link>
                  {relationship?.status === "accepted" ? <span className="friend-state"><Check size={15} /> Friends</span>
                    : relationship?.requester_id === userId ? <span className="friend-state"><Clock3 size={15} /> Request sent</span>
                    : relationship ? <span className="friend-state">Respond to request below</span>
                    : <button className="btn btn-primary btn-sm" disabled={busyId === person.id || Boolean(busyId)} onClick={() => void perform(person.id, () => sendFriendRequest(userId, person.id), "Friend request sent.")}><UserPlus size={15} /> Add</button>}
                </div>
              );
            })}
          </div>
        )}
        {hasSearched && query.trim().length >= 2 && !searching && results.length === 0 && <p className="friends-muted">No matching members found. Try another username.</p>}
      </section>

      {session.demo || !supabase ? (
        <div className="friends-empty"><Users size={28} /><b>Sign in to build your friends list</b><span>Friend requests and your connections are saved to your MIZAKI account.</span></div>
      ) : (
        <div className="friends-columns">
          <section className="friends-panel" aria-labelledby="friends-list-title">
            <div className="friends-panel-title"><h2 id="friends-list-title">Your friends</h2><span>{friends.length}</span></div>
            {loading ? <p className="friends-muted">Loading friends…</p> : friends.length === 0 ? (
              <div className="friends-empty"><Users size={25} /><b>Your circle starts here</b><span>Search for someone above and send your first request.</span></div>
            ) : (
              <div className="friends-list">
                {friends.map((item) => (
                  <div className="friend-row" key={item.id}>
                    <Link className="friend-person" to={`/u/${encodeURIComponent(item.person.username)}`}>
                      <Avatar name={item.person.display_name || item.person.username} src={item.person.avatar_url} size={44} />
                      <span><b>{item.person.display_name || item.person.username}</b><small>@{item.person.username}</small></span>
                    </Link>
                    <div className="friend-actions">
                      <button className="btn btn-tinted btn-sm" disabled={Boolean(busyId)} onClick={() => void message(item.person)}><MessageCircle size={15} /> Message</button>
                      {confirmRemove === item.id ? (
                        <span className="friend-confirm"><button className="friend-icon-btn danger" aria-label="Confirm remove friend" disabled={Boolean(busyId)} onClick={() => void perform(item.id, () => removeFriendship(item.id), "Friend removed.")}><Check size={16} /></button><button className="friend-icon-btn" aria-label="Cancel removal" onClick={() => setConfirmRemove("")}><X size={16} /></button></span>
                      ) : <button className="friend-icon-btn" aria-label={`Remove ${item.person.username} as a friend`} onClick={() => setConfirmRemove(item.id)}><UserRoundMinus size={17} /></button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="friends-side">
            <section className="friends-panel" aria-labelledby="incoming-title">
              <div className="friends-panel-title"><h2 id="incoming-title">Incoming requests</h2><span>{incoming.length}</span></div>
              {incoming.length === 0 ? <p className="friends-muted">No pending requests.</p> : (
                <div className="friends-list">
                  {incoming.map((item) => (
                    <div className="friend-row" key={item.id}>
                      <Link className="friend-person" to={`/u/${encodeURIComponent(item.person.username)}`}>
                        <Avatar name={item.person.display_name || item.person.username} src={item.person.avatar_url} size={40} />
                        <span><b>{item.person.display_name || item.person.username}</b><small>@{item.person.username}</small></span>
                      </Link>
                      <div className="friend-actions">
                        <button className="friend-icon-btn accept" aria-label="Accept friend request" disabled={Boolean(busyId)} onClick={() => void perform(item.id, () => acceptFriendRequest(item.id, userId), "Friend request accepted.")}><Check size={17} /></button>
                        <button className="friend-icon-btn" aria-label="Decline friend request" disabled={Boolean(busyId)} onClick={() => void perform(item.id, () => removeFriendship(item.id), "Friend request declined.")}><X size={17} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="friends-panel" aria-labelledby="outgoing-title">
              <div className="friends-panel-title"><h2 id="outgoing-title">Sent requests</h2><span>{outgoing.length}</span></div>
              {outgoing.length === 0 ? <p className="friends-muted">No sent requests.</p> : (
                <div className="friends-list">
                  {outgoing.map((item) => (
                    <div className="friend-row" key={item.id}>
                      <Link className="friend-person" to={`/u/${encodeURIComponent(item.person.username)}`}>
                        <Avatar name={item.person.display_name || item.person.username} src={item.person.avatar_url} size={40} />
                        <span><b>{item.person.display_name || item.person.username}</b><small>@{item.person.username}</small></span>
                      </Link>
                      <button className="btn btn-quiet btn-sm" disabled={Boolean(busyId)} onClick={() => void perform(item.id, () => removeFriendship(item.id), "Friend request cancelled.")}>Cancel</button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
