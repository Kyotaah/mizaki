const THEMES = ["dark", "midnight", "amoled", "light"];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage can be blocked (private windows, strict privacy settings).
    return null;
  }
}

/**
 * Applies the saved look (theme, accent, motion, glass) before the app renders,
 * so there is no flash of the default theme on load.
 */
export function applySavedTheme(): void {
  const root = document.documentElement;
  const theme = read("mizaki-theme");
  const accent = read("mizaki-accent");

  if (theme && THEMES.includes(theme)) root.dataset.theme = theme;
  if (accent && /^#[0-9a-fA-F]{3,8}$/.test(accent)) root.style.setProperty("--accent", accent);

  root.dataset.reducedMotion = String(read("mizaki-reduced-motion") === "true");
  root.dataset.glassEffects = String(read("mizaki-glass-effects") !== "false");
}
