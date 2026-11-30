import { useEffect, useState } from "react";
import { Bell, Eye, Lock, ShieldCheck, SlidersHorizontal, Check } from "lucide-react";
import type { AppSession } from "../lib/auth";

type Theme = "dark" | "midnight" | "amoled" | "light";
const themes: { id: Theme; name: string; detail: string; colors: string[] }[] = [
  { id: "dark", name: "Dark", detail: "The classic MIZAKI look", colors: ["#111114", "#24202d", "#b8a2ff"] },
  { id: "midnight", name: "Midnight", detail: "Deep blue and violet tones", colors: ["#101522", "#1b2940", "#8eb8ff"] },
  { id: "amoled", name: "AMOLED", detail: "Pure black for OLED screens", colors: ["#000000", "#171717", "#c3a8ff"] },
  { id: "light", name: "Light", detail: "A bright, clean appearance", colors: ["#f4f4f7", "#ffffff", "#7655c8"] },
];
const accents = [
  { name: "Violet", value: "#b8a2ff" },
  { name: "Blue", value: "#78b7ff" },
  { name: "Mint", value: "#78d7b0" },
  { name: "Pink", value: "#f19ac7" },
  { name: "Orange", value: "#f0ad76" },
];

export function Settings({ session }: { session: AppSession }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("mizaki-theme");
    return themes.some((item) => item.id === saved) ? saved as Theme : "dark";
  });
  const [accent, setAccent] = useState(() => localStorage.getItem("mizaki-accent") || accents[0].value);
  const [reducedMotion, setReducedMotion] = useState(() => localStorage.getItem("mizaki-reduced-motion") === "true");
  const [glassEffects, setGlassEffects] = useState(() => localStorage.getItem("mizaki-glass-effects") !== "false");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
    document.documentElement.dataset.glassEffects = String(glassEffects);
    localStorage.setItem("mizaki-theme", theme);
    localStorage.setItem("mizaki-accent", accent);
    localStorage.setItem("mizaki-reduced-motion", String(reducedMotion));
    localStorage.setItem("mizaki-glass-effects", String(glassEffects));
  }, [theme, accent, reducedMotion, glassEffects]);

  return <div className="inner-page">
    <div className="page-heading"><div><span className="eyebrow">MAKE IT YOURS</span><h1>Settings</h1><p>Manage your MIZAKI experience and account preferences.</p></div><div className="profile-shield"><SlidersHorizontal size={22}/></div></div>
    <section className="settings-section">
      <div className="settings-section-heading"><div><span className="eyebrow">PERSONALIZATION</span><h2>Appearance</h2><p>Choose the look and feel of your MIZAKI workspace.</p></div><span className="settings-value">SAVED AUTOMATICALLY</span></div>
      <div className="theme-grid">{themes.map((item) => <button type="button" key={item.id} className={`theme-option ${theme === item.id ? "selected" : ""}`} onClick={() => setTheme(item.id)} aria-pressed={theme === item.id}>
        <span className={`theme-preview theme-preview-${item.id}`}><i/><i/><i/></span>
        <span className="theme-option-copy"><b>{item.name}</b><small>{item.detail}</small></span>
        <span className="theme-check">{theme === item.id && <Check size={14}/>}</span>
      </button>)}</div>
      <div className="settings-subsection"><b>Accent color</b><p>Give buttons and highlights your favorite color.</p><div className="accent-options">{accents.map((item) => <button key={item.value} type="button" className={`accent-swatch ${accent === item.value ? "selected" : ""}`} style={{ "--swatch": item.value } as React.CSSProperties} onClick={() => setAccent(item.value)} aria-label={item.name} aria-pressed={accent === item.value}>{accent === item.value && <Check size={15}/>}</button>)}</div></div>
      <div className="settings-subsection motion-setting"><div><b>Liquid glass effects</b><p>Add subtle translucent surfaces and soft blur to panels.</p></div><button type="button" role="switch" aria-checked={glassEffects} className={`settings-switch ${glassEffects ? "on" : ""}`} onClick={() => setGlassEffects(!glassEffects)}><i/></button></div>
      <div className="settings-subsection motion-setting"><div><b>Reduced motion</b><p>Limit animations and transitions across MIZAKI.</p></div><button type="button" role="switch" aria-checked={reducedMotion} className={`settings-switch ${reducedMotion ? "on" : ""}`} onClick={() => setReducedMotion(!reducedMotion)}><i/></button></div>
    </section>
    <div className="settings-list">
      <section className="settings-card"><div className="settings-icon"><Bell size={19}/></div><div className="settings-copy"><b>Notifications</b><p>Notification preferences will be available with MIZAKI Social.</p></div><span className="coming-label">COMING SOON</span></section>
      <section className="settings-card"><div className="settings-icon"><Eye size={19}/></div><div className="settings-copy"><b>Privacy</b><p>Profile visibility and messaging controls are planned for the social release.</p></div><span className="coming-label">COMING SOON</span></section>
      <section className="settings-card"><div className="settings-icon"><Lock size={19}/></div><div className="settings-copy"><b>Account security</b><p>{session.demo ? "Preview mode has no real account credentials." : "Your account is managed by your connected authentication provider."}</p><span className="settings-value">{session.demo ? "LOCAL PREVIEW" : "AUTHENTICATED ACCOUNT"}</span></div><ShieldCheck className="settings-check" size={19}/></section>
    </div>
  </div>;
}