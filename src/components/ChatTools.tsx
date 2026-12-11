import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, FileText, Hash, Link2, Pin, PinOff, Search, Timer, User, Users } from "lucide-react";
import { Sheet } from "./Sheet";
import { MenuSelect } from "./MenuSelect";
import { StatusDot } from "./StatusDot";
import { formatClock, friendlyError, formatDayLabel, type ChannelRow, type MessageRow } from "../lib/chat";
import {
  STATUS_OPTIONS, TIMEOUT_CHOICES, highlightParts, notificationVerb, statusLabel, type SearchHas, type Status,
} from "../lib/discord";
import { listPinnedMessages, searchMessages, subscribeToPins, type NotificationRow } from "../lib/social";
import { usePresence } from "../lib/presence";
import { haptic } from "../lib/haptics";

function stamp(iso: string): string {
  return `${formatDayLabel(iso)} · ${formatClock(iso)}`;
}

function snippet(message: MessageRow): string {
  return message.content.trim() || (message.attachments?.length ? "Attachment" : "");
}

// --- Pins --------------------------------------------------------------------

export function PinsSheet({
  channel, nameOf, canUnpin, onUnpin, onJump, onClose,
}: {
  channel: ChannelRow;
  nameOf: (id: string) => string;
  canUnpin: boolean;
  onUnpin: (messageId: number) => Promise<void>;
  onJump: (message: MessageRow) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<MessageRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      listPinnedMessages(channel.id)
        .then((list) => { if (!cancelled) setRows(list); })
        .catch((failure) => { if (!cancelled) setError(friendlyError(failure)); });
    };
    load();
    const unsubscribe = subscribeToPins(channel.id, load);
    return () => { cancelled = true; unsubscribe(); };
  }, [channel.id]);

  return (
    <Sheet title="Pinned messages" onClose={onClose} className="tools-sheet">
      <p className="tools-hint">Messages that moderators pinned in #{channel.name}.</p>
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {rows === null && !error && <div className="tools-skeleton skeleton" aria-busy="true" />}
      {rows?.length === 0 && (
        <div className="tools-empty">
          <Pin size={26} aria-hidden="true" />
          <h3>Nothing pinned yet</h3>
          <p>Moderators can pin a message from its menu.</p>
        </div>
      )}
      <ul className="tools-list">
        {rows?.map((message) => (
          <li key={message.id} className="tools-item">
            <button type="button" className="tools-main" onClick={() => onJump(message)}>
              <span className="tools-line"><b>{nameOf(message.author_id)}</b><time>{stamp(message.created_at)}</time></span>
              <span className="tools-text">{snippet(message)}</span>
            </button>
            {canUnpin && (
              <button type="button" className="icon-button flat" aria-label="Unpin message"
                onClick={() => { haptic(); void onUnpin(message.id).then(() => setRows((cur) => cur?.filter((m) => m.id !== message.id) ?? cur)); }}>
                <PinOff size={17} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// --- Search ------------------------------------------------------------------

export function SearchSheet({
  serverId, channels, authors, nameOf, onJump, onClose,
}: {
  serverId: string;
  channels: ChannelRow[];
  authors: { id: string; name: string }[];
  nameOf: (id: string) => string;
  onJump: (message: MessageRow) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [channelId, setChannelId] = useState("");
  const [authorId, setAuthorId] = useState("");
  const [has, setHas] = useState<SearchHas>(null);
  const [results, setResults] = useState<MessageRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ticket = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const ready = query.trim().length >= 2 || authorId !== "" || has !== null;

  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (!ready) { setResults(null); setError(""); setMore(false); return; }
    const mine = ++ticket.current;
    const timer = window.setTimeout(() => {
      setBusy(true);
      searchMessages(serverId, { query: query.trim(), channelId: channelId || null, authorId: authorId || null, has })
        .then((rows) => { if (mine === ticket.current) { setResults(rows); setMore(rows.length >= 25); setError(""); } })
        .catch((failure) => { if (mine === ticket.current) setError(friendlyError(failure)); })
        .finally(() => { if (mine === ticket.current) setBusy(false); });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [serverId, query, channelId, authorId, has, ready]);

  async function loadMore() {
    const last = results?.[results.length - 1];
    if (!last || busy) return;
    setBusy(true);
    try {
      const rows = await searchMessages(serverId, { query: query.trim(), channelId: channelId || null, authorId: authorId || null, has, before: last.id });
      setResults((current) => [...(current ?? []), ...rows]);
      setMore(rows.length >= 25);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  const channelName = useMemo(() => new Map(channels.map((c) => [c.id, c.name])), [channels]);

  return (
    <Sheet title="Search" onClose={onClose} className="tools-sheet">
      <label className="search-box">
        <Search size={17} aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search messages"
          maxLength={100}
          enterKeyHint="search"
          aria-label="Search messages"
        />
      </label>

      <div className="search-filters">
        <MenuSelect label="Channel" variant="pill" value={channelId}
          options={[
            { value: "", label: "Any channel", icon: <Hash size={16} />, description: "Search the whole server" },
            ...channels.map((c) => ({ value: c.id, label: c.name, icon: <Hash size={16} /> })),
          ]}
          onChange={setChannelId} />
        <MenuSelect label="From" variant="pill" value={authorId}
          options={[
            { value: "", label: "Anyone", icon: <Users size={16} />, description: "Messages from every member" },
            ...authors.map((a) => ({ value: a.id, label: a.name, icon: <User size={16} /> })),
          ]}
          onChange={setAuthorId} />
        <div className="chip-row" role="group" aria-label="Contains">
          <button type="button" className={`chip ${has === "file" ? "on" : ""}`} aria-pressed={has === "file"}
            onClick={() => setHas(has === "file" ? null : "file")}><FileText size={14} /> File</button>
          <button type="button" className={`chip ${has === "link" ? "on" : ""}`} aria-pressed={has === "link"}
            onClick={() => setHas(has === "link" ? null : "link")}><Link2 size={14} /> Link</button>
        </div>
      </div>

      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {!ready && <p className="tools-hint">Type at least two letters, or pick a person or a filter.</p>}
      {ready && results?.length === 0 && !busy && (
        <div className="tools-empty"><Search size={26} aria-hidden="true" /><h3>No messages found</h3><p>Try fewer words or another channel.</p></div>
      )}

      <ul className="tools-list" aria-busy={busy}>
        {results?.map((message) => (
          <li key={message.id} className="tools-item">
            <button type="button" className="tools-main" onClick={() => onJump(message)}>
              <span className="tools-line">
                <b>{nameOf(message.author_id)}</b>
                <span className="tools-where">#{channelName.get(message.channel_id) ?? "channel"}</span>
                <time>{stamp(message.created_at)}</time>
              </span>
              <span className="tools-text">
                {highlightParts(snippet(message), query).map((part, index) =>
                  part.hit ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {more && <button type="button" className="btn btn-gray btn-block" onClick={() => void loadMore()} disabled={busy}>{busy ? "Loading…" : "Show more"}</button>}
    </Sheet>
  );
}

// --- Notifications -----------------------------------------------------------

export function NotificationsSheet({
  items, nameOf, channelLabel, onOpen, onMarkAll, onClose,
}: {
  items: NotificationRow[];
  nameOf: (id: string | null) => string;
  channelLabel: (item: NotificationRow) => string;
  onOpen: (item: NotificationRow) => void;
  onMarkAll: () => void;
  onClose: () => void;
}) {
  const unread = items.filter((item) => !item.read_at).length;
  return (
    <Sheet title="Mentions" onClose={onClose} className="tools-sheet">
      <div className="tools-bar">
        <p className="tools-hint">{unread > 0 ? `${unread} new` : "You are all caught up."}</p>
        {unread > 0 && <button type="button" className="btn btn-gray btn-sm" onClick={onMarkAll}>Mark all read</button>}
      </div>
      {items.length === 0 && (
        <div className="tools-empty"><Bell size={26} aria-hidden="true" /><h3>No mentions yet</h3><p>You will see replies and @mentions here.</p></div>
      )}
      <ul className="tools-list">
        {items.map((item) => (
          <li key={item.id} className={`tools-item ${item.read_at ? "" : "is-new"}`}>
            <button type="button" className="tools-main" onClick={() => onOpen(item)}>
              <span className="tools-line">
                <b>{nameOf(item.actor_id)}</b>
                <span className="tools-verb">{notificationVerb(item.kind)}</span>
                <time>{stamp(item.created_at)}</time>
              </span>
              <span className="tools-where">{channelLabel(item)}</span>
              <span className="tools-text">{item.preview}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// --- Status ------------------------------------------------------------------

export function StatusSheet({ onClose }: { onClose: () => void }) {
  const presence = usePresence();
  const mine = presence.mine;
  const [custom, setCustom] = useState(mine?.custom_status ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const status: Status = mine?.status ?? "online";

  useEffect(() => { setCustom((current) => current || mine?.custom_status || ""); }, [mine?.custom_status]);

  async function run(change: Parameters<typeof presence.update>[0]) {
    setError("");
    setSaving(true);
    try {
      await presence.update(change);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet title="Your status" onClose={onClose} className="tools-sheet">
      {error && <div className="banner banner-error" role="alert">{error}</div>}

      <div className="group" role="radiogroup" aria-label="Status">
        {STATUS_OPTIONS.map((option) => (
          <button key={option.id} type="button" role="radio" aria-checked={status === option.id}
            className={`row status-option ${status === option.id ? "is-selected" : ""}`}
            onClick={() => { haptic(); void run({ status: option.id }); }} disabled={saving}>
            <StatusDot status={option.id === "invisible" ? "offline" : option.id} size={14} label={false} />
            <span className="row-body">
              <span className="row-title">{option.label}</span>
              <span className="row-sub">{option.hint}</span>
            </span>
          </button>
        ))}
      </div>

      <form className="status-custom" onSubmit={(event) => { event.preventDefault(); void run({ custom }); }}>
        <label htmlFor="custom-status">Custom status</label>
        <div className="status-custom-row">
          <input id="custom-status" className="text-input" value={custom} maxLength={80}
            onChange={(event) => setCustom(event.target.value)} placeholder="What are you up to?" />
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving || custom.trim() === (mine?.custom_status ?? "")}>Save</button>
        </div>
        {mine?.custom_status && (
          <button type="button" className="btn-link" onClick={() => { setCustom(""); void run({ custom: "" }); }}>Clear status</button>
        )}
      </form>

      <div className="group">
        <div className="row">
          <span className="row-body">
            <span className="row-title">Read receipts</span>
            <span className="row-sub">Show "Seen" in direct messages. You only see others' receipts while yours are on.</span>
          </span>
          <button type="button" role="switch" aria-label="Read receipts" aria-checked={mine?.read_receipts ?? true}
            className={`switch ${(mine?.read_receipts ?? true) ? "on" : ""}`}
            onClick={() => void run({ readReceipts: !(mine?.read_receipts ?? true) })}><i /></button>
        </div>
      </div>
      <p className="group-footer">Right now you appear {statusLabel(status === "invisible" ? "offline" : status).toLowerCase()}.</p>
    </Sheet>
  );
}

// --- Moderation controls inside the member list ------------------------------

export function NicknameForm({ initial, onSave }: { initial: string; onSave: (nickname: string) => Promise<void> }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(initial), [initial]);
  const changed = value.trim() !== initial.trim();

  return (
    <form
      className="member-nick-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !changed) return;
        setBusy(true);
        void onSave(value.trim()).finally(() => setBusy(false));
      }}
    >
      <input className="text-input" value={value} maxLength={32} placeholder="No nickname"
        onChange={(event) => setValue(event.target.value)} aria-label="Nickname in this server" />
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !changed}>Save</button>
    </form>
  );
}

export function TimeoutControl({ secondsLeft, onSet }: { secondsLeft: number; onSet: (minutes: number) => void }) {
  return (
    <div className="member-tool-field">
      <span>{secondsLeft > 0 ? "Timed out" : "Timeout"}</span>
      {secondsLeft > 0 ? (
        <button type="button" className="btn btn-gray btn-sm" onClick={() => onSet(0)}>Remove timeout</button>
      ) : (
        <MenuSelect
          label="Timeout length"
          value=""
          placeholder="Choose how long"
          options={TIMEOUT_CHOICES.map((c) => ({
            value: String(c.minutes), label: c.label, icon: <Timer size={16} />,
            description: "They can read but not send messages",
          }))}
          onChange={(value) => { if (value) onSet(Number(value)); }}
        />
      )}
    </div>
  );
}
