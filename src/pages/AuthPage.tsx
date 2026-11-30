import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, Gamepad2, LockKeyhole, Mail, Sparkles, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { hasSupabaseConfig } from "../lib/supabase";
import { resendSignupConfirmation, signIn, signUp, startDemo } from "../lib/auth";

type Mode = "signin" | "signup";
type SignupStep = "welcome" | "details" | "verify";

export function AuthPage() {
  const [mode, setMode] = useState<Mode>("signup");
  const [step, setStep] = useState<SignupStep>("welcome");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const navigate = useNavigate();

  function changeMode(next: Mode) {
    setMode(next);
    setStep(next === "signup" ? "welcome" : "details");
    setMessage("");
    setNotice("");
  }

  async function submitSignIn(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      await signIn(email.trim(), password);
      navigate("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSignup(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setNotice("");
    const cleanUsername = username.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      setMessage("Username must be 3–20 characters and use only letters, numbers, or underscores.");
      return;
    }
    setBusy(true);
    try {
      await signUp(email.trim(), password, cleanUsername, displayName.trim() || cleanUsername);
      setStep("verify");
      setNotice("We sent a verification link to your email. Open it to finish creating your MIZAKI account.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create your account.");
    } finally {
      setBusy(false);
    }
  }

  async function resendLink() {
    setMessage("");
    setNotice("");
    setBusy(true);
    try {
      await resendSignupConfirmation(email.trim());
      setNotice("A fresh verification link has been sent. Check your inbox.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to resend the verification link.");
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
          <div className="auth-card-heading">
            <span className="eyebrow">{mode === "signin" ? "YOUR PLAYER SPACE" : step === "verify" ? "ONE LAST STEP" : "WELCOME TO MIZAKI"}</span>
            <h2>{mode === "signin" ? "Welcome back." : step === "welcome" ? "Find your place." : step === "verify" ? "Check your inbox." : "Create your space."}</h2>
            <p>{mode === "signin" ? "Sign in to continue your journey." : step === "welcome" ? "A home for your gaming identity, progress, and people." : step === "verify" ? "Enter the 6-digit code we sent to " + email + "." : "Choose how players will know you."}</p>
          </div>
          <div className="auth-tabs">
            <button type="button" className={mode === "signup" ? "selected" : ""} onClick={() => changeMode("signup")}>Create account</button>
            <button type="button" className={mode === "signin" ? "selected" : ""} onClick={() => changeMode("signin")}>Sign in</button>
          </div>

          {mode === "signup" && step === "welcome" && (
            <div className="signup-welcome">
              <div className="signup-welcome-mark"><Gamepad2 size={30}/></div>
              <div className="signup-benefits">
                <div><Check size={15}/><span>Build your player identity</span></div>
                <div><Check size={15}/><span>Track achievements and progress</span></div>
                <div><Check size={15}/><span>Connect with the MIZAKI community</span></div>
              </div>
              <button className="primary-button auth-submit" type="button" onClick={() => { setStep("details"); setMessage(""); }}>Get started <ArrowRight size={17}/></button>
              <button className="preview-button" type="button" onClick={preview}>Explore interactive preview <ArrowRight size={16}/></button>
            </div>
          )}

          {mode === "signup" && step === "details" && (
            <form onSubmit={submitSignup}>
              <label>Username</label>
              <div className="field-wrap"><span className="at-prefix">@</span><input autoComplete="username" placeholder="yourusername" value={username} maxLength={20} onChange={e => { const value = e.target.value.replace(/[^a-zA-Z0-9_]/g, ""); setUsername(value); if (!displayName) setDisplayName(value); }} required/></div>
              <span className="auth-field-help">3–20 characters · letters, numbers, and underscores</span>
              <label>Display name</label>
              <div className="field-wrap"><UserRound size={17}/><input autoComplete="nickname" placeholder="How you want to appear" value={displayName} onChange={e => setDisplayName(e.target.value)}/></div>
              <span className="auth-field-help">Spaces, symbols, and emojis are welcome.</span>
              <label>Email address</label>
              <div className="field-wrap"><Mail size={17}/><input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required/></div>
              <label>Password</label>
              <div className="field-wrap"><LockKeyhole size={17}/><input type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="At least 8 characters" minLength={8} value={password} onChange={e => setPassword(e.target.value)} required/><button className="password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
              {message && <div className="form-message">{message}</div>}
              <button className="primary-button auth-submit" disabled={busy || !hasSupabaseConfig}>{busy ? "Please wait…" : "Create account"}<ArrowRight size={17}/></button>
              <button className="auth-back-button" type="button" onClick={() => { setStep("welcome"); setMessage(""); }}>Back</button>
            </form>
          )}

          {mode === "signup" && step === "verify" && (
            <div className="signup-sent">
              <div className="signup-sent-icon"><Mail size={28}/></div>
              <h3>Check your inbox</h3>
              <p>We sent a secure verification link to <strong>{email}</strong>.</p>
              <p>Open the email and tap <strong>Verify my email</strong>. MIZAKI will open its verification checker and finish setting up your account.</p>
              {notice && <div className="auth-notice">{notice}</div>}
              {message && <div className="form-message">{message}</div>}
              <button className="primary-button auth-submit" type="button" disabled={busy} onClick={resendLink}>{busy ? "Sending…" : "Resend verification link"}<ArrowRight size={17}/></button>
              <button className="auth-back-button" type="button" onClick={() => { setStep("details"); setMessage(""); setNotice(""); }}>Back to account details</button>
            </div>
          )}

          {mode === "signin" && (
            <form onSubmit={submitSignIn}>
              <label>Email address</label><div className="field-wrap"><Mail size={17}/><input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required/></div>
              <label>Password</label><div className="field-wrap"><LockKeyhole size={17}/><input type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Your password" value={password} onChange={e => setPassword(e.target.value)} required/><button className="password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div>
              {message && <div className="form-message">{message}</div>}
              <button className="primary-button auth-submit" disabled={busy || !hasSupabaseConfig}>{busy ? "Please wait…" : "Sign in"}<ArrowRight size={17}/></button>
            </form>
          )}

          {!hasSupabaseConfig && <div className="setup-notice"><b>Authentication setup required</b><span>Connect Supabase to enable real accounts. You can explore the interface in preview mode below.</span></div>}
          {mode === "signin" && <button className="preview-button" type="button" onClick={preview}>Explore interactive preview <ArrowRight size={16}/></button>}
          <p className="auth-terms">By continuing, you agree to use MIZAKI respectfully and follow community guidelines.</p>
        </div>
        <div className="auth-bottom-note">A new home for your gaming life <span>✦</span></div>
      </div>
    </div>
  );
}
