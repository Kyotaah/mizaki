import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Link2Off } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { hasSupabaseConfig } from "../lib/supabase";
import { friendlyError, joinServer } from "../lib/chat";
import { PENDING_INVITE_KEY } from "../lib/invite";

/** Opens an invite link such as /join/a1b2c3d4e5 and drops the member into the server. */
export function JoinInvite({ session }: { session: AppSession }) {
  const { code = "" } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    try {
      sessionStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      // Storage can be unavailable in private windows; joining still works.
    }

    if (!hasSupabaseConfig || session.demo) {
      setError("Joining servers needs a real MIZAKI account.");
      return;
    }

    joinServer(code.trim().toLowerCase())
      .then((serverId) => navigate(`/servers/${serverId}`, { replace: true }))
      .catch((failure) => setError(friendlyError(failure)));
  }, [code, navigate, session.demo]);

  if (error) {
    return (
      <div className="status-inline">
        <span className="tile tile-xl tile-red"><Link2Off size={26} /></span>
        <h1>Couldn't join</h1>
        <p>{error}</p>
        <Link className="btn btn-primary btn-lg" to="/servers">
          Browse servers
        </Link>
      </div>
    );
  }

  return (
    <div className="status-inline" role="status" aria-live="polite">
      <div className="boot-spinner" aria-hidden="true" />
      <p>Joining server…</p>
    </div>
  );
}
