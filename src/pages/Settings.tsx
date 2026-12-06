import { useEffect, useState } from "react";
import { Bell, Check, Eye, ShieldCheck, Sparkles, Wind } from "lucide-react";
import type { AppSession } from "../lib/auth";
import { PageHeader } from "../components/PageHeader";
import { haptic } from "../lib/haptics";
import { syncThemeColor } from "../lib/theme";

type Theme = "dark" | "midnight" | "amoled" | "light";

const themes: { id: Theme; name: string }[] = [
  { id: "dark", name: "Dark" },
  { id: "midnight", name: "Midnight" },
  { id: "amoled", name: "AMOLED" },
  { id: "light", name: "Light" },
];

const accents = [
  { name: "Violet", value: "#b8a2ff" },
  { name: "Blue", value: "#78b7ff" },
  { name: "Mint", value: "#78d7b0" },
  { name: "Pink", value: "#f19ac7" },
  { name: "Orange", value: "#f0ad76" },
];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked in private windows; the look still applies for this visit.
  }
}

export function Settings({ session }: { session: AppSession }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = read("mizaki-theme");
    return themes.some((item) => item.id === saved) ? (saved as Theme) : "dark";
  });
  const [accent, setAccent] = useState(() => read("mizaki-accent") || accents[0].value);
  const [reducedMotion, setReducedMotion] = useState(() => read("mizaki-reduced-motion") === "true");
  const [glassEffects, setGlassEffects] = useState(() => read("mizaki-glass-effects") !== "false");

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    syncThemeColor(theme);
    root.style.setProperty("--accent", accent);
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.glassEffects = String(glassEffects);
    save("mizaki-theme", theme);
    save("mizaki-accent", accent);
    save("mizaki-reduced-motion", String(reducedMotion));
    save("mizaki-glass-effects", String(glassEffects));
  }, [theme, accent, reducedMotion, glassEffects]);

  const accentName = accents.find((item) => item.value === accent)?.name ?? "Custom";

  return (
    <div className="settings-page">
      <PageHeader title="Settings" subtitle="Make MIZAKI look and feel the way you like. Changes save automatically." />

      <div className="stack">
        <section aria-labelledby="appearance-title">
          <h2 className="group-title" id="appearance-title">Appearance</h2>
          <div className="theme-grid" role="group" aria-label="Theme">
            {themes.map((item) => (
              <button
                type="button"
                key={item.id}
                className={`theme-option ${theme === item.id ? "selected" : ""}`}
                onClick={() => {
                  haptic(6);
                  setTheme(item.id);
                }}
                aria-pressed={theme === item.id}
              >
                <span className={`theme-preview theme-preview-${item.id}`} aria-hidden="true">
                  <i className="tp-bar" />
                  <i className="tp-card" />
                  <i className="tp-card tp-short" />
                  <i className="tp-dot" />
                </span>
                <span className="theme-name">
                  {item.name}
                  <span className="theme-check" aria-hidden="true">{theme === item.id && <Check size={13} strokeWidth={3} />}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="accent-title">
          <h2 className="group-title" id="accent-title">Accent colour</h2>
          <div className="group">
            <div className="row accent-row">
              <div className="accent-options" role="group" aria-label="Accent colour">
                {accents.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`accent-swatch ${accent === item.value ? "selected" : ""}`}
                    style={{ "--swatch": item.value } as React.CSSProperties}
                    onClick={() => {
                      haptic(6);
                      setAccent(item.value);
                    }}
                    aria-label={item.name}
                    aria-pressed={accent === item.value}
                  >
                    <Check size={16} strokeWidth={3} />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="group-footer">{accentName} is used for buttons, links and highlights.</p>
        </section>

        <section aria-labelledby="effects-title">
          <h2 className="group-title" id="effects-title">Effects</h2>
          <div className="group">
            <div className="row has-tile">
              <span className="tile tile-blue"><Sparkles size={17} /></span>
              <span className="row-body">
                <span className="row-title" id="glass-label">Glass effects</span>
                <span className="row-sub">Frosted, see-through bars and panels.</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={glassEffects}
                aria-labelledby="glass-label"
                className={`switch ${glassEffects ? "on" : ""}`}
                onClick={() => {
                  haptic(10);
                  setGlassEffects(!glassEffects);
                }}
              >
                <i />
              </button>
            </div>
            <div className="row has-tile">
              <span className="tile tile-teal"><Wind size={17} /></span>
              <span className="row-body">
                <span className="row-title" id="motion-label">Reduce motion</span>
                <span className="row-sub">Fewer animations and transitions.</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={reducedMotion}
                aria-labelledby="motion-label"
                className={`switch ${reducedMotion ? "on" : ""}`}
                onClick={() => {
                  haptic(10);
                  setReducedMotion(!reducedMotion);
                }}
              >
                <i />
              </button>
            </div>
          </div>
        </section>

        <section aria-labelledby="account-title">
          <h2 className="group-title" id="account-title">Account</h2>
          <div className="group">
            <div className="row has-tile">
              <span className="tile tile-green"><ShieldCheck size={17} /></span>
              <span className="row-body">
                <span className="row-title">Security</span>
                <span className="row-sub">
                  {session.demo
                    ? "Preview mode has no real account credentials."
                    : "Your sign-in is handled securely by MIZAKI's account service."}
                </span>
              </span>
              <span className="chip">{session.demo ? "Preview" : "Signed in"}</span>
            </div>
            <div className="row has-tile">
              <span className="tile tile-red"><Bell size={17} /></span>
              <span className="row-body">
                <span className="row-title">Notifications</span>
                <span className="row-sub">Choose what you hear about.</span>
              </span>
              <span className="chip">Planned</span>
            </div>
            <div className="row has-tile">
              <span className="tile tile-indigo"><Eye size={17} /></span>
              <span className="row-body">
                <span className="row-title">Privacy</span>
                <span className="row-sub">Control who can find and message you.</span>
              </span>
              <span className="chip">Planned</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
