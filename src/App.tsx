import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import { getDemoSession, sessionFromSupabase, type AppSession } from "./lib/auth";
import { Shell } from "./components/Shell";
import { PageLoader } from "./components/PageLoader";
import { PENDING_INVITE_KEY } from "./lib/invite";

// Each page downloads only when it is opened, which keeps the first load small and fast.
const AuthPage = lazy(() => import("./pages/AuthPage").then((m) => ({ default: m.AuthPage })));
const VerificationPage = lazy(() => import("./pages/VerificationPage").then((m) => ({ default: m.VerificationPage })));
const Dashboard = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));
const RobloxConnect = lazy(() => import("./pages/RobloxConnect").then((m) => ({ default: m.RobloxConnect })));
const Achievements = lazy(() => import("./pages/Achievements").then((m) => ({ default: m.Achievements })));
const PublicProfile = lazy(() => import("./pages/PublicProfile").then((m) => ({ default: m.PublicProfile })));
const Admin = lazy(() => import("./pages/Admin").then((m) => ({ default: m.Admin })));
const Shop = lazy(() => import("./pages/Shop").then((m) => ({ default: m.Shop })));
const Servers = lazy(() => import("./pages/Servers").then((m) => ({ default: m.Servers })));
const ServerView = lazy(() => import("./pages/ServerView").then((m) => ({ default: m.ServerView })));
const ServerSettingsPage = lazy(() => import("./pages/ServerSettingsPage").then((m) => ({ default: m.ServerSettingsPage })));
const Messages = lazy(() => import("./pages/Messages").then((m) => ({ default: m.Messages })));
const Friends = lazy(() => import("./pages/Friends").then((m) => ({ default: m.Friends })));
const JoinInvite = lazy(() => import("./pages/JoinInvite").then((m) => ({ default: m.JoinInvite })));

/** Sends signed-out visitors to the sign-in page, remembering an invite link they opened. */
function GuestRedirect() {
  const { pathname } = useLocation();
  const invite = pathname.match(/^\/join\/([A-Za-z0-9]+)/);

  if (invite) {
    try {
      sessionStorage.setItem(PENDING_INVITE_KEY, invite[1].toLowerCase());
    } catch {
      // Storage can be unavailable; the visitor can paste the invite again after signing in.
    }
  }

  return <Navigate to="/auth" replace />;
}

function afterSignInPath(): string {
  try {
    const code = sessionStorage.getItem(PENDING_INVITE_KEY);
    if (code) return `/join/${code}`;
  } catch {
    // Ignore unavailable storage.
  }
  return "/";
}

export default function App() {
  const [session, setSession] = useState<AppSession | null>(() => getDemoSession());
  const [ready, setReady] = useState(!supabase);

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
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/auth/verify" element={<VerificationPage />} />
        <Route
          path="/auth"
          element={session ? <Navigate to={afterSignInPath()} replace /> : <AuthPage />}
        />

        <Route path="/u/:username" element={<PublicProfile session={session} />} />

        <Route
          path="/"
          element={session ? <Shell session={session} /> : <GuestRedirect />}
        >
          <Route index element={<Dashboard session={session!} />} />
          <Route path="profile" element={<Navigate to="/settings?section=profile" replace />} />
          <Route path="settings" element={<Settings session={session!} />} />
          <Route path="roblox" element={<RobloxConnect />} />
          <Route path="achievements" element={<Achievements />} />
          <Route path="shop" element={<Shop session={session!} />} />
          <Route path="admin" element={<Admin />} />
          <Route path="servers" element={<Servers session={session!} />} />
          <Route path="messages" element={<Messages session={session!} />} />
          <Route path="friends" element={<Friends session={session!} />} />
          <Route path="messages/:conversationId" element={<Messages session={session!} />} />
          <Route path="servers/:serverId/settings" element={<ServerSettingsPage session={session!} />} />
          <Route path="servers/:serverId" element={<ServerView session={session!} />} />
          <Route path="servers/:serverId/:channelId" element={<ServerView session={session!} />} />
          <Route path="join/:code" element={<JoinInvite session={session!} />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
