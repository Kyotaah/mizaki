
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { supabase } from "../lib/supabase";

type AccessState = "checking" | "authorized" | "unauthorized" | "error";
type AdminRole = "owner" | "admin";

const RICKROLL_VIDEO =
  "https://fzlxobdhqhiujpzxzsdw.supabase.co/storage/v1/object/public/admin-media/rick-astley-never-gonna-give-you-up-official-video-4k-remaster-ytmp4.savetube.vip.mp4";

export function Admin() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);

  const [access, setAccess] = useState<AccessState>("checking");
  const [role, setRole] = useState<AdminRole | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const checkAccess = useCallback(async () => {
    setAccess("checking");
    setError("");

    try {
      if (!supabase) {
        setAccess("unauthorized");
        return;
      }

      const { data, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const token = data.session?.access_token;

      if (!token) {
        setAccess("unauthorized");
        return;
      }

      const response = await fetch("/api/admin/me", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401 || response.status === 403) {
        setAccess("unauthorized");
        return;
      }

      const result = await response.json() as {
        authorized?: boolean;
        role?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Could not verify access.");
      }

      if (
        result.authorized &&
        (result.role === "owner" || result.role === "admin")
      ) {
        setRole(result.role);
        setAccess("authorized");
        return;
      }

      setAccess("unauthorized");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
      setAccess("error");
    }
  }, []);

  useEffect(() => {
    checkAccess();
  }, [checkAccess, attempt]);

  useEffect(() => {
    if (access !== "unauthorized") return;

    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1;

    video.play().catch(() => {
      navigate("/", { replace: true });
    });
  }, [access, navigate]);

  function handleVideoError() {
    navigate("/", { replace: true });
  }

  return (
    <div className="admin-gate">
      <style>{`
        .admin-gate {
          min-height: 65vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px 0;
        }

        .admin-gate-card {
          width: 100%;
          max-width: 760px;
          border: 1px solid #292630;
          background: linear-gradient(145deg, #15131b, #101014);
          border-radius: 18px;
          padding: 30px;
          text-align: center;
        }

        .admin-gate-icon {
          width: 54px;
          height: 54px;
          display: grid;
          place-items: center;
          margin: 0 auto 18px;
          border-radius: 16px;
          background: #282235;
          color: #c4b2ff;
        }

        .admin-gate h1 {
          font: 800 25px Manrope, sans-serif;
          letter-spacing: -1px;
          margin: 0 0 9px;
        }

        .admin-gate p {
          color: #9995a2;
          font-size: 12px;
          line-height: 1.7;
        }

        .admin-video {
          display: block;
          width: 100%;
          aspect-ratio: 16 / 9;
          object-fit: contain;
          border: 1px solid #302b3a;
          border-radius: 12px;
          margin-top: 22px;
          background: #000;
        }

        .admin-studio-label {
          display: inline-block;
          color: #b9a6ed;
          background: #282235;
          border: 1px solid #393149;
          border-radius: 6px;
          padding: 6px 9px;
          font-size: 8px;
          letter-spacing: 1.2px;
          font-weight: 700;
          margin-bottom: 16px;
        }

        .admin-studio-panel {
          margin-top: 25px;
          padding: 20px;
          border: 1px solid #302b3a;
          border-radius: 12px;
          background: #111115;
          text-align: left;
        }

        .admin-studio-panel h2 {
          font: 700 15px Manrope, sans-serif;
          margin: 0 0 8px;
        }

        .admin-studio-panel p {
          margin: 0;
        }

        .admin-gate-button {
          border: 1px solid #393441;
          border-radius: 9px;
          padding: 11px 16px;
          background: #211e29;
          color: #eeeaf7;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
          margin-top: 18px;
        }

        @media (max-width: 560px) {
          .admin-gate-card {
            padding: 22px 15px;
          }

          .admin-gate h1 {
            font-size: 22px;
          }
        }
      `}</style>

      {access === "checking" && (
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>
          <h1>Checking access</h1>
          <p>Verifying your MIZAKI permissions...</p>
        </div>
      )}

      {access === "unauthorized" && (
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>

          <h1>Nothing to see here.</h1>
          <p>This area is reserved for MIZAKI administrators.</p>

          <video
            ref={videoRef}
            className="admin-video"
            src={RICKROLL_VIDEO}
            autoPlay
            loop
            playsInline
            preload="auto"
            controls={false}
            muted={false}
            onError={handleVideoError}
          />
        </div>
      )}

      {access === "error" && (
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <LockKeyhole size={24} />
          </div>
          <h1>Couldn't verify access</h1>
          <p>{error}</p>

          <button
            className="admin-gate-button"
            onClick={() => setAttempt(value => value + 1)}
          >
            Try again
          </button>

          <button
            className="admin-gate-button"
            onClick={() => navigate("/")}
          >
            Back to Overview
          </button>
        </div>
      )}

      {access === "authorized" && (
        <div className="admin-gate-card">
          <div className="admin-gate-icon">
            <ShieldCheck size={25} />
          </div>

          <span className="admin-studio-label">
            {role === "owner"
              ? "OWNER ACCESS VERIFIED"
              : "ADMIN ACCESS VERIFIED"}
          </span>

          <h1>Admin Achievement Studio</h1>

          <p>
            Welcome to the MIZAKI administration workspace.
          </p>

          <div className="admin-studio-panel">
            <h2>Achievement management</h2>
            <p>
              Your permissions are verified. The management tools
              are the next part we're building.
            </p>
          </div>

          <button
            className="admin-gate-button"
            onClick={() => navigate("/")}
          >
            Back to Overview
          </button>
        </div>
      )}
    </div>
  );
}
