import { useState, type FormEvent } from "react";
import { Copy, Hash, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { Sheet } from "./Sheet";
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
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description);
  const [isPublic, setIsPublic] = useState(server.is_public);
  const [channelName, setChannelName] = useState("");
  const [channelTopic, setChannelTopic] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const inviteLink = `${window.location.origin}/join/${server.invite_code}`;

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
    <Sheet title={`${server.name} settings`} onClose={onClose} className="settings-sheet">
      {error && (
        <div className="banner banner-error" role="alert">
          <div>{error}</div>
        </div>
      )}
      {note && (
        <div className="banner banner-success" role="status">
          <div>{note}</div>
        </div>
      )}

      <div className="stack">
        <section aria-labelledby="invite-title">
          <h3 className="group-title" id="invite-title">Invite people</h3>
          <div className="group form-group">
            <label className="form-row" htmlFor="invite-link">
              <span>Link</span>
              <input id="invite-link" readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-tinted btn-sm" onClick={() => void copy(inviteLink, "Invite link")}>
                <Copy size={14} /> Copy
              </button>
            </label>
            <label className="form-row" htmlFor="invite-code-field">
              <span>Code</span>
              <input id="invite-code-field" readOnly value={server.invite_code} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn btn-tinted btn-sm" onClick={() => void copy(server.invite_code, "Invite code")}>
                <Copy size={14} /> Copy
              </button>
            </label>
            {canManageServer && (
              <button type="button" className="row" onClick={rotate} disabled={busy}>
                <span className="row-body"><span className="row-title">Make a new invite code</span><span className="row-sub">The old link stops working.</span></span>
                <RefreshCw size={16} className="row-chevron" />
              </button>
            )}
          </div>
        </section>

        {canManageServer && (
          <form onSubmit={saveGeneral}>
            <h3 className="group-title">General</h3>
            <div className="group form-group">
              <label className="form-row" htmlFor="set-name">
                <span>Name</span>
                <input id="set-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={40} required />
              </label>
              <label className="form-row" htmlFor="set-desc">
                <span>About</span>
                <input id="set-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="Optional" />
              </label>
              <div className="row">
                <span className="row-body">
                  <span className="row-title" id="listed-label">Listed in Discover</span>
                  <span className="row-sub">Anyone signed in can find and join.</span>
                </span>
                <button type="button" role="switch" aria-checked={isPublic} aria-labelledby="listed-label" className={`switch ${isPublic ? "on" : ""}`} onClick={() => setIsPublic(!isPublic)}>
                  <i />
                </button>
              </div>
            </div>
            <button className="btn btn-primary btn-block settings-save" type="submit" disabled={busy || name.trim().length < 2}>
              Save changes
            </button>
          </form>
        )}

        {canManageChannels && (
          <section aria-labelledby="channels-title">
            <h3 className="group-title" id="channels-title">Channels</h3>
            <div className="group">
              {channels.map((channel) => (
                <div key={channel.id} className="row">
                  <Hash size={17} aria-hidden="true" className="row-lead" />
                  <span className="row-body"><span className="row-title">{channel.name}</span></span>
                  <button
                    type="button"
                    className="icon-button flat"
                    onClick={() => removeChannel(channel)}
                    disabled={busy || channels.length <= 1}
                    aria-label={`Delete channel ${channel.name}`}
                    title={channels.length <= 1 ? "A server needs at least one channel" : "Delete channel"}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addChannel} className="settings-new-channel">
              <div className="group form-group">
                <label className="form-row" htmlFor="new-channel">
                  <span>New</span>
                  <input
                    id="new-channel"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="script-help"
                    maxLength={30}
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </label>
                <label className="form-row" htmlFor="new-channel-topic">
                  <span>Topic</span>
                  <input
                    id="new-channel-topic"
                    value={channelTopic}
                    onChange={(e) => setChannelTopic(e.target.value)}
                    placeholder="Optional"
                    maxLength={120}
                  />
                </label>
              </div>
              <button className="btn btn-primary btn-block settings-save" type="submit" disabled={busy || !channelName.trim()}>
                Create channel
              </button>
            </form>
          </section>
        )}

        <section aria-label={isOwner ? "Danger zone" : "Leave server"}>
          <div className="group">
            {isOwner ? (
              <button type="button" className="row row-danger has-tile" onClick={removeServer} disabled={busy}>
                <span className="tile tile-red"><Trash2 size={17} /></span>
                <span className="row-body"><span className="row-title">Delete server forever</span></span>
              </button>
            ) : (
              <button type="button" className="row row-danger has-tile" onClick={leave} disabled={busy}>
                <span className="tile tile-red"><LogOut size={17} /></span>
                <span className="row-body"><span className="row-title">Leave server</span></span>
              </button>
            )}
          </div>
        </section>
      </div>
    </Sheet>
  );
}
