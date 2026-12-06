import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, BadgeCheck, Eye, EyeOff, Gamepad2, Info, Mail, Trophy, UserRound, Users } from "lucide-react";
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

  const heading =
    mode === "signin" ? "Welcome back" :
    step === "welcome" ? "Find your place" :
    step === "verify" ? "Check your inbox" : "Create your space";
  const subheading =
    mode === "signin" ? "Sign in to pick up where you left off." :
    step === "welcome" ? "A home for your gaming identity, progress and people." :
    step === "verify" ? `Open the link we sent to ${email} to activate your account.` : "Choose how other players will know you.";

  const passwordToggle = (
    <button className="password-toggle" type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)}>
      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  return (
    <div className="auth-layout">
      <div className="auth-visual" aria-hidden="true">
        <div className="auth-brand"><span className="brand-mark">M</span><b>MIZAKI</b></div>
        <div className="auth-visual-content">
          <h1>Your gaming life, all in one place.</h1>
          <p>Track your progress. Find your people. Build your world.</p>
        </div>
        <div className="showcase">
          <div className="show-card show-profile">
            <span className="avatar" style={{ "--size": "52px" } as React.CSSProperties}>N</span>
            <div><b>Nova</b><span>@novaplays</span></div>
            <span className="chip chip-green"><BadgeCheck size={14} /> Verified on Roblox</span>
          </div>
          <div className="show-card show-toast">
            <span className="tile tile-orange"><Trophy size={17} /></span>
            <div><b>Achievement unlocked</b><span>Badge Collector</span></div>
          </div>
          <div className="show-card show-chat">
            <div className="show-bubble"><i className="avatar" style={{ "--size": "26px" } as React.CSSProperties}>R</i><span>Anyone up for a round tonight?</span></div>
            <div className="show-bubble mine"><span>Count me in</span></div>
          </div>
        </div>
      </div>

      <div className="auth-form-side">
        <div className="auth-card">
          <div className="auth-mobile-brand"><span className="brand-mark">M</span></div>
          <div className="auth-card-heading">
            <h2>{heading}</h2>
            <p>{subheading}</p>
          </div>

          {step !== "verify" && (
            <div className="segmented auth-tabs" style={{ "--n": 2, "--i": mode === "signup" ? 0 : 1 } as React.CSSProperties}>
              <button type="button" aria-pressed={mode === "signup"} onClick={() => changeMode("signup")}>Create account</button>
              <button type="button" aria-pressed={mode === "signin"} onClick={() => changeMode("signin")}>Sign in</button>
            </div>
          )}

          {mode === "signup" && step === "welcome" && (
            <div className="signup-welcome">
              <div className="group">
                <div className="row has-tile"><span className="tile tile-blue"><UserRound size={17} /></span><span className="row-body"><span className="row-title">Build your player identity</span></span></div>
                <div className="row has-tile"><span className="tile tile-orange"><Trophy size={17} /></span><span className="row-body"><span className="row-title">Track achievements and progress</span></span></div>
                <div className="row has-tile"><span className="tile tile-indigo"><Users size={17} /></span><span className="row-body"><span className="row-title">Chat with the MIZAKI community</span></span></div>
              </div>
              <div className="auth-actions">
                <button className="btn btn-primary btn-block btn-lg" type="button" onClick={() => { setStep("details"); setMessage(""); }}>Get started <ArrowRight size={18} /></button>
                <button className="btn btn-tinted btn-block btn-lg" type="button" onClick={preview}><Gamepad2 size={18} /> Explore the preview</button>
              </div>
            </div>
          )}

          {mode === "signup" && step === "details" && (
            <form onSubmit={submitSignup} className="auth-form">
              <div className="group form-group">
                <label className="form-row" htmlFor="su-username"><span>Username</span><span className="at-prefix">@</span><input id="su-username" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="yourusername" value={username} maxLength={20} onChange={(e) => { const value = e.target.value.replace(/[^a-zA-Z0-9_]/g, ""); setUsername(value); if (!displayName) setDisplayName(value); }} required /></label>
                <label className="form-row" htmlFor="su-display"><span>Display name</span><input id="su-display" autoComplete="nickname" placeholder="How you appear" value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
                <label className="form-row" htmlFor="su-email"><span>Email</span><input id="su-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
                <label className="form-row" htmlFor="su-pass"><span>Password</span><input id="su-pass" type={showPassword ? "text" : "password"} autoComplete="new-password" placeholder="8+ characters" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />{passwordToggle}</label>
              </div>
              <p className="group-footer">Usernames are 3–20 letters, numbers or underscores. Your display name can use spaces, symbols and emojis.</p>
              {message && <div className="banner banner-error">{message}</div>}
              <div className="auth-actions">
                <button className="btn btn-primary btn-block btn-lg" disabled={busy || !hasSupabaseConfig}>{busy ? "Please wait…" : "Create account"}</button>
                <button className="btn btn-plain btn-block" type="button" onClick={() => { setStep("welcome"); setMessage(""); }}>Back</button>
              </div>
            </form>
          )}

          {mode === "signup" && step === "verify" && (
            <div className="signup-sent">
              <span className="tile tile-xl tile-blue"><Mail size={28} /></span>
              <p>We sent a secure link to <strong>{email}</strong>. Open the email and tap <strong>Verify my email</strong>. MIZAKI finishes setting up your account.</p>
              {notice && <div className="banner banner-success">{notice}</div>}
              {message && <div className="banner banner-error">{message}</div>}
              <div className="auth-actions">
                <button className="btn btn-primary btn-block btn-lg" type="button" disabled={busy} onClick={resendLink}>{busy ? "Sending…" : "Resend verification link"}</button>
                <button className="btn btn-plain btn-block" type="button" onClick={() => { setStep("details"); setMessage(""); setNotice(""); }}>Back to account details</button>
              </div>
            </div>
          )}

          {mode === "signin" && (
            <form onSubmit={submitSignIn} className="auth-form">
              <div className="group form-group">
                <label className="form-row" htmlFor="si-email"><span>Email</span><input id="si-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
                <label className="form-row" htmlFor="si-pass"><span>Password</span><input id="si-pass" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} required />{passwordToggle}</label>
              </div>
              {message && <div className="banner banner-error">{message}</div>}
              <div className="auth-actions">
                <button className="btn btn-primary btn-block btn-lg" disabled={busy || !hasSupabaseConfig}>{busy ? "Please wait…" : "Sign in"}</button>
                <button className="btn btn-tinted btn-block btn-lg" type="button" onClick={preview}><Gamepad2 size={18} /> Explore the preview</button>
              </div>
            </form>
          )}

          {!hasSupabaseConfig && (
            <div className="banner setup-banner"><Info size={18} /><div><b>Accounts aren't connected yet</b><p>Connect Supabase to enable real accounts. You can still explore the preview.</p></div></div>
          )}
          <p className="auth-terms">By continuing, you agree to use MIZAKI respectfully and follow the community guidelines.</p>
        </div>
      </div>
    </div>
  );
}
