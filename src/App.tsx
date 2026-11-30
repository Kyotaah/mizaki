
import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { getDemoSession, sessionFromSupabase, type AppSession } from "./lib/auth";
import { Shell } from "./components/Shell";
import { AuthPage } from "./pages/AuthPage";
import { VerificationPage } from "./pages/VerificationPage";
import { Dashboard } from "./pages/Dashboard";
import { Profile } from "./pages/Profile";
import { Settings } from "./pages/Settings";
import { RobloxConnect } from "./pages/RobloxConnect";
import { Achievements } from "./pages/Achievements";
import { PublicProfile } from "./pages/PublicProfile";
import { Admin } from "./pages/Admin";

export default function App() {
  const [session, setSession] = useState<AppSession | null>(() => getDemoSession());
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    const savedTheme = localStorage.getItem("mizaki-theme");
    const savedAccent = localStorage.getItem("mizaki-accent");
    const reducedMotion = localStorage.getItem("mizaki-reduced-motion");
    const glassEffects = localStorage.getItem("mizaki-glass-effects");
    if (savedTheme && ["dark", "midnight", "amoled", "light"].includes(savedTheme)) {
      document.documentElement.dataset.theme = savedTheme;
    }
    if (savedAccent) document.documentElement.style.setProperty("--accent", savedAccent);
    document.documentElement.dataset.reducedMotion = String(reducedMotion === "true");
    document.documentElement.dataset.glassEffects = String(glassEffects !== "false");
  }, []);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setSession(sessionFromSupabase(data.session));
      setReady(true);
    });

    const { data } = supabase.auth.onAuthStateChange(
      (_event, next: Session | null) => {
        setSession(sessionFromSupabase(next));
      }
    );

    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) {
    return (
      <div className="boot-screen" role="status" aria-live="polite">
        <div className="boot-loader">
          <div className="brand-mark">M</div>
          <div className="boot-spinner" aria-hidden="true" />
        </div>
        <span className="boot-label">Preparing your space…</span>
        <div className="boot-progress" aria-hidden="true"><i /></div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/auth/verify" element={<VerificationPage />} />
      <Route
        path="/auth"
        element={session ? <Navigate to="/" replace /> : <AuthPage />}
      />

      <Route path="/u/:username" element={<PublicProfile />} />

      <Route
        path="/"
        element={session ? <Shell session={session} /> : <Navigate to="/auth" replace />}
      >
        <Route index element={<Dashboard session={session!} />} />
        <Route path="profile" element={<Profile session={session!} />} />
        <Route path="settings" element={<Settings session={session!} />} />
        <Route path="roblox" element={<RobloxConnect />} />
        <Route path="achievements" element={<Achievements />} />
        <Route path="admin" element={<Admin />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
