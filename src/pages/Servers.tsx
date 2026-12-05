import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Compass, Hash, Lock, Plus, Users } from "lucide-react";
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
        <header className="servers-hero">
          <span className="eyebrow">MIZAKI SOCIAL</span>
          <h1>Servers need a real account</h1>
          <p>
            Chat is stored in your Supabase project, so it is switched off in local preview mode. Connect Supabase
            and sign in with a real account to create servers, make channels and chat in real time.
          </p>
        </header>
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

  return (
    <div className="servers-page">
      <header className="servers-hero">
        <span className="eyebrow">MIZAKI SOCIAL</span>
        <h1>Your servers</h1>
        <p>Make a home for your squad, your game or your scripts. Everything updates live.</p>
      </header>

      {error && (
        <div className="form-alert form-alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="form-alert" role="status">
          {notice}
        </div>
      )}

      <section aria-labelledby="my-servers-title" className="servers-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">MEMBER OF</span>
            <h2 id="my-servers-title">Joined servers</h2>
          </div>
        </div>

        {mine === null ? (
          <div className="server-grid" aria-busy="true">
            {[0, 1, 2].map((key) => (
              <div key={key} className="server-card skeleton" />
            ))}
          </div>
        ) : mine.length === 0 ? (
          <p className="empty-note">You have not joined any servers yet. Create one below or join with an invite.</p>
        ) : (
          <div className="server-grid">
            {mine.map((server) => (
              <Link key={server.id} to={`/servers/${server.id}`} className="server-card">
                <Avatar name={server.name} src={server.icon_url} size={46} square />
                <div className="server-card-text">
                  <strong>{server.name}</strong>
                  <span>{server.description || "No description yet."}</span>
                </div>
                <em className="server-card-flag">
                  {server.owner_id === session.user.id ? "OWNER" : server.is_public ? "PUBLIC" : "PRIVATE"}
                </em>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="servers-two-col">
        <form className="info-panel servers-form" onSubmit={handleCreate}>
          <div className="panel-title">
            <div>
              <span className="eyebrow">NEW</span>
              <h3>Create a server</h3>
            </div>
            <Plus size={18} aria-hidden="true" />
          </div>

          <label className="form-label" htmlFor="server-name">
            Server name
          </label>
          <input
            id="server-name"
            className="plain-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={40}
            placeholder="Obby Builders"
            required
          />

          <label className="form-label" htmlFor="server-description">
            Description <small>(optional)</small>
          </label>
          <input
            id="server-description"
            className="plain-input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={200}
            placeholder="What is this server about?"
          />

          <label className="check-row">
            <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} />
            <span>
              <b>Listed in Discover</b>
              <small>Anyone signed in can find and join. Turn off for invite-only.</small>
            </span>
          </label>

          <button className="primary-button" type="submit" disabled={busy || name.trim().length < 2}>
            Create server
          </button>
        </form>

        <form
          className="info-panel servers-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleJoin(invite);
          }}
        >
          <div className="panel-title">
            <div>
              <span className="eyebrow">HAVE AN INVITE?</span>
              <h3>Join a server</h3>
            </div>
            <Users size={18} aria-hidden="true" />
          </div>

          <label className="form-label" htmlFor="invite-code">
            Invite code or link
          </label>
          <input
            id="invite-code"
            className="plain-input"
            value={invite}
            onChange={(event) => setInvite(event.target.value)}
            placeholder="a1b2c3d4e5"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />

          <button className="primary-button" type="submit" disabled={busy || !invite.trim()}>
            Join server
          </button>
        </form>
      </div>

      <section aria-labelledby="discover-title" className="servers-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">COMMUNITIES</span>
            <h2 id="discover-title">Discover</h2>
          </div>
          <Compass size={18} aria-hidden="true" />
        </div>

        {joinable.length === 0 ? (
          <p className="empty-note">No public servers to show yet. Be the first and create one.</p>
        ) : (
          <div className="server-grid">
            {joinable.map((server) => (
              <div key={server.id} className="server-card">
                <Avatar name={server.name} src={server.icon_url} size={46} square />
                <div className="server-card-text">
                  <strong>{server.name}</strong>
                  <span>{server.description || "No description yet."}</span>
                </div>
                <button
                  className="mini-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void handleJoin(server.invite_code)}
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="servers-footnote">
        <Hash size={13} aria-hidden="true" /> Be kind. <Lock size={13} aria-hidden="true" /> Never share passwords or
        account cookies with anyone.
      </p>
    </div>
  );
}
