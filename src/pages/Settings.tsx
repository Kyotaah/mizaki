import { Bell, Eye, Lock, MonitorSmartphone, ShieldCheck, SlidersHorizontal } from "lucide-react";
import type { AppSession } from "../lib/auth";

export function Settings({ session }: { session: AppSession }) {
  return <div className="inner-page"><div className="page-heading"><div><span className="eyebrow">MAKE IT YOURS</span><h1>Settings</h1><p>Manage your MIZAKI experience and account preferences.</p></div><div className="profile-shield"><SlidersHorizontal size={22}/></div></div>
    <div className="settings-list">
      <section className="settings-card"><div className="settings-icon"><MonitorSmartphone size={19}/></div><div className="settings-copy"><b>Appearance</b><p>MIZAKI currently uses the Minimal Dark design system.</p><span className="settings-value">MINIMAL · DARK</span></div><span className="coming-label">MORE THEMES SOON</span></section>
      <section className="settings-card"><div className="settings-icon"><Bell size={19}/></div><div className="settings-copy"><b>Notifications</b><p>Notification preferences will be available with MIZAKI Social.</p></div><span className="coming-label">COMING SOON</span></section>
      <section className="settings-card"><div className="settings-icon"><Eye size={19}/></div><div className="settings-copy"><b>Privacy</b><p>Profile visibility and messaging controls are planned for the social release.</p></div><span className="coming-label">COMING SOON</span></section>
      <section className="settings-card"><div className="settings-icon"><Lock size={19}/></div><div className="settings-copy"><b>Account security</b><p>{session.demo ? "Preview mode has no real account credentials." : "Your account is managed by your connected authentication provider."}</p><span className="settings-value">{session.demo ? "LOCAL PREVIEW" : "AUTHENTICATED ACCOUNT"}</span></div><ShieldCheck className="settings-check" size={19}/></section>
    </div>
  </div>;
}