import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, Compass, Link2, MessageCircle, Plus } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import {
  createServer,
  discoverServers,
  friendlyError,
  joinServer,
  listMyServers,
  type ServerRow,
} from "../lib/chat";
import { Avatar } from "../components/Avatar";
import { PageHeader } from "../components/PageHeader";
import { Sheet } from "../components/Sheet";

function inviteCodeFrom(value: string): string {
  // Accepts a bare code or a full link such as https://site/join/abc123.
  const trimmed = value.trim();
  const last = trimmed.split(/[/?#]/).filter(Boolean).pop() ?? "";
  return last.toLowerCase();
}

export function Servers({ session }: { session: AppSession }) {
  const navigate = useNavigate();
  const [mine, setMine] = useState<ServerRow[] | null>(null);
  const [discover, setDiscover] = useState<ServerRow[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<null | "create" | "join">(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [invite, setInvite] = useState("");

  const load = useCallback(async () => {
    try {
      const [own, found] = await Promise.all([listMyServers(session.user.id), discoverServers()]);
      setMine(own);
      setDiscover(found);
      setError("");
    } catch (failure) {
      setError(friendlyError(failure));
      setMine((current) => current ?? []);
    }
  }, [session.user.id]);

  useEffect(() => {
    if (!hasSupabaseConfig || session.demo) return;
    void load();
  }, [load, session.demo]);

  if (!hasSupabaseConfig || session.demo) {
    return (
      <div className="servers-page">
        <PageHeader title="Servers" />
        <div className="empty">
          <span className="tile tile-xl tile-indigo"><MessageCircle size={28} /></span>
          <b>Servers need a real account</b>
          <span>
            Chat is stored in your own MIZAKI database, so it's switched off in preview mode. Sign in with a real
            account to create servers, add channels and chat live.
          </span>
        </div>
      </div>
    );
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const id = await createServer(name.trim(), description.trim(), isPublic);
      navigate(`/servers/${id}`);
    } catch (failure) {
      setError(friendlyError(failure));
      setBusy(false);
    }
  }

  async function handleJoin(code: string) {
    if (busy) return;
    const cleaned = inviteCodeFrom(code);

    if (!cleaned) {
      setError("Paste an invite code or link first.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const id = await joinServer(cleaned);
      navigate(`/servers/${id}`);
    } catch (failure) {
      setError(friendlyError(failure));
      setBusy(false);
    }
  }

  const mineIds = new Set((mine ?? []).map((server) => server.id));
  const joinable = discover.filter((server) => !mineIds.has(server.id));
  const flagOf = (server: ServerRow) =>
    server.owner_id === session.user.id ? "Owner" : server.is_public ? "Public" : "Private";

  const errorBanner = error && (
    <div className="banner banner-error" role="alert">
      <div>{error}</div>
    </div>
  );

  return (
    <div className="servers-page">
      <PageHeader title="Servers" subtitle="A home for your squad, your game or your scripts. Everything updates live.">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setError(""); setSheet("create"); }}>
          <Plus size={16} /> New
        </button>
      </PageHeader>

      {!sheet && errorBanner}
      {notice && (
        <div className="banner banner-success" role="status">
          <div>{notice}</div>
        </div>
      )}

      <div className="stack">
        <section aria-labelledby="my-servers-title">
          <h2 className="group-title" id="my-servers-title">Your servers</h2>
          {mine === null ? (
            <div className="group" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <div key={key} className="row server-row">
                  <span className="skeleton skeleton-avatar" />
                  <span className="row-body"><span className="skeleton skeleton-line" /><span className="skeleton skeleton-line short" /></span>
                </div>
              ))}
            </div>
          ) : mine.length === 0 ? (
            <div className="empty">
              <span className="tile tile-xl tile-indigo"><MessageCircle size={28} /></span>
              <b>No servers yet</b>
              <span>Create your own, or join one with an invite.</span>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => { setError(""); setSheet("create"); }}>Create a server</button>
                <button type="button" className="btn btn-tinted" onClick={() => { setError(""); setSheet("join"); }}>Join with invite</button>
              </div>
            </div>
          ) : (
            <div className="group">
              {mine.map((server) => (
                <Link key={server.id} to={`/servers/${server.id}`} className="row server-row">
                  <Avatar name={server.name} src={server.icon_url} size={48} square />
                  <span className="row-body">
                    <span className="row-title">{server.name}</span>
                    <span className="row-sub">{server.description || "No description yet."}</span>
                  </span>
                  <span className="chip">{flagOf(server)}</span>
                  <ChevronRight size={16} className="row-chevron" />
                </Link>
              ))}
            </div>
          )}
          {mine !== null && mine.length > 0 && (
            <div className="row-actions">
              <button type="button" className="btn btn-tinted btn-sm" onClick={() => { setError(""); setSheet("join"); }}>
                <Link2 size={15} /> Join with invite
              </button>
            </div>
          )}
        </section>

        <section aria-labelledby="discover-title">
          <h2 className="group-title" id="discover-title">Discover</h2>
          {joinable.length === 0 ? (
            <div className="empty">
              <span className="tile tile-xl tile-teal"><Compass size={28} /></span>
              <b>Nothing to discover yet</b>
              <span>No public servers to show right now. Be the first and create one.</span>
            </div>
          ) : (
            <div className="group">
              {joinable.map((server) => (
                <div key={server.id} className="row server-row">
                  <Avatar name={server.name} src={server.icon_url} size={48} square />
                  <span className="row-body">
                    <span className="row-title">{server.name}</span>
                    <span className="row-sub">{server.description || "No description yet."}</span>
                  </span>
                  <button className="btn btn-tinted btn-sm" type="button" disabled={busy} onClick={() => void handleJoin(server.invite_code)}>
                    Join
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="group-footer">Be kind, and never share passwords or account cookies with anyone.</p>
        </section>
      </div>

      {sheet && (
        <Sheet title={sheet === "create" ? "New server" : "Join a server"} onClose={() => setSheet(null)}>
          <div className="segmented sheet-segmented" style={{ "--n": 2, "--i": sheet === "create" ? 0 : 1 } as React.CSSProperties}>
            <button type="button" aria-pressed={sheet === "create"} onClick={() => { setError(""); setSheet("create"); }}>Create</button>
            <button type="button" aria-pressed={sheet === "join"} onClick={() => { setError(""); setSheet("join"); }}>Join</button>
          </div>

          {errorBanner}

          {sheet === "create" ? (
            <form className="sheet-form" onSubmit={handleCreate}>
              <div className="group form-group">
                <label className="form-row" htmlFor="server-name">
                  <span>Name</span>
                  <input id="server-name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={40} placeholder="Obby Builders" required />
                </label>
                <label className="form-row" htmlFor="server-description">
                  <span>About</span>
                  <input id="server-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} placeholder="Optional" />
                </label>
                <div className="row">
                  <span className="row-body">
                    <span className="row-title" id="public-label">Listed in Discover</span>
                    <span className="row-sub">Anyone signed in can find and join. Turn off for invite-only.</span>
                  </span>
                  <button type="button" role="switch" aria-checked={isPublic} aria-labelledby="public-label" className={`switch ${isPublic ? "on" : ""}`} onClick={() => setIsPublic(!isPublic)}>
                    <i />
                  </button>
                </div>
              </div>
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy || name.trim().length < 2}>
                {busy ? "Creating…" : "Create server"}
              </button>
            </form>
          ) : (
            <form
              className="sheet-form"
              onSubmit={(event) => {
                event.preventDefault();
                void handleJoin(invite);
              }}
            >
              <div className="group form-group">
                <label className="form-row" htmlFor="invite-code">
                  <span>Invite</span>
                  <input id="invite-code" value={invite} onChange={(event) => setInvite(event.target.value)} placeholder="Code or link" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                </label>
              </div>
              <p className="group-footer">Paste an invite code like a1b2c3d4e5, or the full invite link.</p>
              <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy || !invite.trim()}>
                {busy ? "Joining…" : "Join server"}
              </button>
            </form>
          )}
        </Sheet>
      )}

    </div>
  );
}
