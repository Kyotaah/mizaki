import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Gamepad2, LoaderCircle, ShieldCheck, XCircle } from "lucide-react";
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

  return (
    <main className="verification-page">
      <section className="verification-card">
        <div className="verification-brand"><span className="brand-mark">M</span><b>MIZAKI</b></div>
        <div className={`verification-emblem ${status}`}>
          {status === "checking" ? <LoaderCircle size={34} className="verification-spin" /> :
            status === "success" ? <CheckCircle2 size={38} /> : <XCircle size={38} />}
        </div>
        <span className="eyebrow">MIZAKI ACCOUNT SECURITY</span>
        <h1>{status === "checking" ? "Verifying your email" : status === "success" ? "You're verified!" : "Verification needs attention"}</h1>
        <p>{message}</p>
        {status === "success" && <div className="verification-ready"><ShieldCheck size={17}/> Your player identity is ready</div>}
        {status === "checking" && <div className="verification-progress"><span /></div>}
        {status === "success" ? (
          <Link className="primary-button verification-action" to="/">Enter MIZAKI <ArrowRight size={17}/></Link>
        ) : status === "error" ? (
          <Link className="primary-button verification-action" to="/auth">Return to sign in <ArrowRight size={17}/></Link>
        ) : (
          <div className="verification-wait"><Gamepad2 size={15}/> Securing your player space</div>
        )}
      </section>
    </main>
  );
}
