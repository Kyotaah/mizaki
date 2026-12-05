import { useEffect, useRef, useState, type FormEvent } from "react";
import { Copy, Hash, LogOut, RefreshCw, Trash2, X } from "lucide-react";
import {
  createChannel,
  deleteChannel,
  deleteServer,
  friendlyError,
  leaveServer,
  normalizeChannelName,
  rotateInvite,
  updateServer,
  type ChannelRow,
  type ServerRow,
} from "../lib/chat";

type Props = {
  server: ServerRow;
  channels: ChannelRow[];
  meId: string;
  isOwner: boolean;
  canManageServer: boolean;
  canManageChannels: boolean;
  onClose: () => void;
  onServerUpdated: (server: ServerRow) => void;
  onChannelsChanged: () => void;
  onLeft: () => void;
};

export function ServerSettings({
  server,
  channels,
  meId,
  isOwner,
  canManageServer,
  canManageChannels,
  onClose,
  onServerUpdated,
  onChannelsChanged,
  onLeft,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [isPublic, setIsPublic] = useState(server.is_public);
  const [channelName, setChannelName] = useState("");
  const [channelTopic, setChannelTopic] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const inviteLink = `${window.location.origin}/join/${server.invite_code}`;

  useEffect(() => {
    dialogRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(task: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNote("");

    try {
      await task();
      if (success) setNote(success);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${label} copied.`);
      setError("");
    } catch {
      setError("Copy is blocked here. Select the text and copy it by hand.");
    }
  }

  function saveGeneral(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const updated = await updateServer(server.id, {
        name: name.trim(),
        description: description.trim(),
        is_public: isPublic,
      });
      onServerUpdated(updated);
    }, "Server updated.");
  }

  function addChannel(event: FormEvent) {
    event.preventDefault();
    const cleaned = normalizeChannelName(channelName);

    if (!cleaned) {
      setError("Use letters, numbers and dashes for the channel name.");
      return;
    }

    void run(async () => {
      const nextPosition = channels.reduce((highest, channel) => Math.max(highest, channel.position), -1) + 1;
      await createChannel(server.id, cleaned, channelTopic.trim(), nextPosition);
      setChannelName("");
      setChannelTopic("");
      onChannelsChanged();
    }, `Channel #${cleaned} created.`);
  }

  function removeChannel(channel: ChannelRow) {
    if (!window.confirm(`Delete #${channel.name} and all of its messages? This cannot be undone.`)) return;

    void run(async () => {
      await deleteChannel(channel.id);
      onChannelsChanged();
    }, `#${channel.name} deleted.`);
  }

  function rotate() {
    if (!window.confirm("Create a new invite code? The old code will stop working.")) return;

    void run(async () => {
      const code = await rotateInvite(server.id);
      onServerUpdated({ ...server, invite_code: code });
    }, "New invite code created.");
  }

  function leave() {
    if (!window.confirm(`Leave ${server.name}?`)) return;

    void run(async () => {
      await leaveServer(server.id, meId);
      onLeft();
    });
  }

  function removeServer() {
    const typed = window.prompt(`Type "${server.name}" to delete this server and everything in it forever.`);
    if (typed !== server.name) return;

    void run(async () => {
      await deleteServer(server.id);
      onLeft();
    });
  }

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${server.name} settings`}
        tabIndex={-1}
        ref={dialogRef}
      >
        <header className="sheet-head">
          <div>
            <span className="eyebrow">SERVER SETTINGS</span>
            <h2>{server.name}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </header>

        {error && (
          <div className="form-alert form-alert-error" role="alert">
            {error}
          </div>
        )}
        {note && (
          <div className="form-alert" role="status">
            {note}
          </div>
        )}

        <section className="sheet-section">
          <h3>Invite people</h3>
          <div className="copy-row">
            <input className="plain-input" readOnly value={inviteLink} aria-label="Invite link" onFocus={(e) => e.target.select()} />
            <button className="mini-button" onClick={() => void copy(inviteLink, "Invite link")}>
              <Copy size={14} /> Copy
            </button>
          </div>
          <div className="copy-row">
            <input className="plain-input" readOnly value={server.invite_code} aria-label="Invite code" onFocus={(e) => e.target.select()} />
            <button className="mini-button" onClick={() => void copy(server.invite_code, "Invite code")}>
              <Copy size={14} /> Copy
            </button>
            {canManageServer && (
              <button className="mini-button" onClick={rotate} disabled={busy}>
                <RefreshCw size={14} /> New code
              </button>
            )}
          </div>
        </section>

        {canManageServer && (
          <form className="sheet-section" onSubmit={saveGeneral}>
            <h3>General</h3>
            <label className="form-label" htmlFor="set-name">
              Name
            </label>
            <input id="set-name" className="plain-input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={40} required />
            <label className="form-label" htmlFor="set-desc">
              Description
            </label>
            <input id="set-desc" className="plain-input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
            <label className="check-row">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
              <span>
                <b>Listed in Discover</b>
                <small>Anyone signed in can find and join.</small>
              </span>
            </label>
            <button className="primary-button" type="submit" disabled={busy || name.trim().length < 2}>
              Save changes
            </button>
          </form>
        )}

        {canManageChannels && (
          <section className="sheet-section">
            <h3>Channels</h3>
            <ul className="settings-channels">
              {channels.map((channel) => (
                <li key={channel.id}>
                  <Hash size={15} aria-hidden="true" />
                  <span>{channel.name}</span>
                  <button
                    className="icon-button"
                    onClick={() => removeChannel(channel)}
                    disabled={busy || channels.length <= 1}
                    aria-label={`Delete channel ${channel.name}`}
                    title={channels.length <= 1 ? "A server needs at least one channel" : "Delete channel"}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>

            <form onSubmit={addChannel}>
              <label className="form-label" htmlFor="new-channel">
                New channel
              </label>
              <input
                id="new-channel"
                className="plain-input"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="script-help"
                maxLength={30}
                autoCapitalize="none"
                spellCheck={false}
              />
              <input
                className="plain-input"
                value={channelTopic}
                onChange={(e) => setChannelTopic(e.target.value)}
                placeholder="Topic (optional)"
                maxLength={120}
                aria-label="Channel topic"
              />
              <button className="primary-button" type="submit" disabled={busy || !channelName.trim()}>
                Create channel
              </button>
            </form>
          </section>
        )}

        <section className="sheet-section sheet-danger">
          <h3>{isOwner ? "Danger zone" : "Leave server"}</h3>
          {isOwner ? (
            <button className="danger-button" onClick={removeServer} disabled={busy}>
              <Trash2 size={15} /> Delete server forever
            </button>
          ) : (
            <button className="danger-button" onClick={leave} disabled={busy}>
              <LogOut size={15} /> Leave server
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
