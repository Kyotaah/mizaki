import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Gamepad2, LockKeyhole, Mail, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { hasSupabaseConfig } from "../lib/supabase";
import { signIn, signUp, startDemo } from "../lib/auth";

export function AuthPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const navigate = useNavigate();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      if (mode === "signup") await signUp(email, password);
      else await signIn(email, password);
      navigate("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function preview() {
    startDemo();
    navigate("/");
  }

  return (
    <div className="auth-layout">
      <div className="auth-visual">
        <div className="auth-brand"><div className="brand-mark">M</div><b>MIZAKI</b></div>
        <div className="auth-visual-content">
          <div className="eyebrow"><Sparkles size={14}/> YOUR NEXT PLAYER ERA</div>
          <h1>Your gaming life,<br/><span>all in one place.</span></h1>
          <p>Track your progress. Find your people. Build your world.</p>
          <div className="visual-orbit"><div className="orbit-ring ring-one"/><div className="orbit-ring ring-two"/><div className="orbit-core"><Gamepad2 size={34}/></div><div className="orbit-chip chip-one">PLAYER 01</div><div className="orbit-chip chip-two">LEVEL UP</div></div>
        </div>
        <div className="auth-visual-foot"><span>PLAY.</span><span>CONNECT.</span><span>DISCOVER.</span></div>
      </div>
      <div className="auth-form-side">
        <div className="auth-mobile-brand"><div className="brand-mark">M</div><b>MIZAKI</b></div>
        <div className="auth-card">
          <div className="auth-card-heading"><span className="eyebrow">WELCOME TO MIZAKI</span><h2>{mode === "signup" ? "Create your space." : "Welcome back."}</h2><p>{mode === "signup" ? "Start building your gaming identity." : "Sign in to continue your journey."}</p></div>
          <div className="auth-tabs"><button className={mode === "signup" ? "selected" : ""} onClick={() => setMode("signup")}>Create account</button><button className={mode === "signin" ? "selected" : ""} onClick={() => setMode("signin")}>Sign in</button></div>
          <form onSubmit={submit}>
            <label>Email address</label><div className="field-wrap"><Mail size={17}/><input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required/></div>
            <label>Password</label><div className="field-wrap"><LockKeyhole size={17}/><input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder="At least 8 characters" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required/></div>
            {message && <div className="form-message">{message}</div>}
            <button className="primary-button auth-submit" disabled={busy || !hasSupabaseConfig}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}<ArrowRight size={17}/></button>
          </form>
          {!hasSupabaseConfig && <div className="setup-notice"><b>Authentication setup required</b><span>Connect Supabase to enable real accounts. You can explore the interface in preview mode below.</span></div>}
          <button className="preview-button" onClick={preview}>Explore interactive preview <ArrowRight size={16}/></button>
          <p className="auth-terms">By continuing, you agree to use MIZAKI respectfully and follow community guidelines.</p>
        </div>
        <div className="auth-bottom-note">A new home for your gaming life <span>✦</span></div>
      </div>
    </div>
  );
}