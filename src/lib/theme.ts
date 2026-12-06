const THEMES = ["dark", "midnight", "amoled", "light"];

// Matches --bg of each theme, so the phone's status bar blends in with the page.
const THEME_COLORS: Record<string, string> = {
  dark: "#0a0a0c",
  midnight: "#070b18",
  amoled: "#000000",
  light: "#f2f2f7",
};

/** Tints the browser toolbar to match the current theme. */
export function syncThemeColor(theme: string): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[theme] ?? THEME_COLORS.dark;
}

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
  syncThemeColor(root.dataset.theme ?? "dark");
  if (accent && /^#[0-9a-fA-F]{3,8}$/.test(accent)) root.style.setProperty("--accent", accent);

  root.dataset.reducedMotion = String(read("mizaki-reduced-motion") === "true");
  root.dataset.glassEffects = String(read("mizaki-glass-effects") !== "false");
}
