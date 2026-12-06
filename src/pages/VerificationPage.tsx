import { useEffect, useState } from "react";
import { ArrowRight, Check, LoaderCircle, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

type Status = "checking" | "success" | "error";

export function VerificationPage() {
  const [status, setStatus] = useState<Status>("checking");
  const [message, setMessage] = useState("Checking your secure verification link…");

  useEffect(() => {
    let active = true;

    async function verify() {
      if (!supabase) {
        if (active) {
          setStatus("error");
          setMessage("MIZAKI authentication is not configured. Please try again later.");
        }
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (!active) return;

      if (error || !data.session?.user) {
        setStatus("error");
        setMessage("This verification link may have expired or already been used. Request a new link and try again.");
        return;
      }

      const user = data.session.user;
      const username = String(user.user_metadata?.username || "");
      const displayName = String(user.user_metadata?.display_name || username);
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        setStatus("error");
        setMessage("Your account details could not be verified. Please contact MIZAKI support.");
        return;
      }

      const { error: profileError } = await supabase.from("profiles").upsert({
        id: user.id,
        username,
        display_name: displayName,
        bio: "Building my gaming identity on MIZAKI.",
      }, { onConflict: "id" });

      if (!active) return;
      if (profileError) {
        setStatus("error");
        setMessage(profileError.code === "23505"
          ? "Your email is verified, but that username was claimed by someone else. Please contact MIZAKI support."
          : "Your email is verified, but we couldn't finish creating your profile. Please contact MIZAKI support.");
        return;
      }

      setStatus("success");
      setMessage("Your email is verified and your player profile is ready.");
    }

    void verify();
    return () => { active = false; };
  }, []);

  const title = status === "checking" ? "Verifying your email" : status === "success" ? "You're verified" : "Verification needs attention";

  return (
    <main className="status-page">
      <section className="status-card" aria-live="polite">
        <span className="brand-mark status-brand">M</span>
        <div className={`status-emblem ${status}`} aria-hidden="true">
          {status === "checking" ? <LoaderCircle size={34} className="spin" /> :
            status === "success" ? <Check size={38} strokeWidth={3} /> : <TriangleAlert size={34} />}
        </div>
        <h1>{title}</h1>
        <p>{message}</p>
        {status === "success" ? (
          <Link className="btn btn-primary btn-block btn-lg" to="/">Enter MIZAKI <ArrowRight size={18} /></Link>
        ) : status === "error" ? (
          <Link className="btn btn-primary btn-block btn-lg" to="/auth">Back to sign in <ArrowRight size={18} /></Link>
        ) : (
          <div className="progress status-progress"><i /></div>
        )}
      </section>
    </main>
  );
}
