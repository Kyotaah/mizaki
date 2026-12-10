/**
 * Bridge to the MIZAKI Android app.
 *
 * The Android app is a native shell around this website. It exposes a small
 * `window.MizakiNative` object (see android/mizaki-app) so the web UI can show
 * native-only controls, such as built-in Mochy detection. In a normal browser
 * none of this exists and every helper here returns a harmless default.
 *
 * This file is kept free of JSX so the Node test runner can import it.
 */

export type NativeDetectionSource = "media-browser" | "media-session" | "none";

export type NativeInfo = {
  version: string;
  /** This phone holds a MIZAKI device credential. */
  linked: boolean;
  /** The background listener is running. */
  monitoring: boolean;
  mochyInstalled: boolean;
  /** Notification access was granted, which enables the second detection layer. */
  listenerAccess: boolean;
  notificationsAllowed: boolean;
  connection: string;
  playback: string;
  title: string;
  artist: string;
  source: NativeDetectionSource;
  publishStatus: string;
};

export type MizakiNativeApi = {
  getInfo(): string;
  pairWithCode(code: string): void;
  startMonitoring(): void;
  stopMonitoring(): void;
  unlink(): void;
  openListenerSettings(): void;
  requestNotificationPermission(): void;
  openMochy(): void;
  setChrome(color: string, lightContent: boolean): void;
};

export const NATIVE_EVENT = "mizaki-native";

type NativeWindow = { MizakiNative?: Partial<MizakiNativeApi> };

export function getNativeBridge(): MizakiNativeApi | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as NativeWindow).MizakiNative;
  if (!bridge || typeof bridge.getInfo !== "function") return null;
  return bridge as MizakiNativeApi;
}

export function isNativeApp(): boolean {
  return getNativeBridge() !== null;
}

function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function parseNativeInfo(raw: unknown): NativeInfo | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const source = row.source === "media-browser" || row.source === "media-session" ? row.source : "none";
  return {
    version: text(row.version, 24),
    linked: row.linked === true,
    monitoring: row.monitoring === true,
    mochyInstalled: row.mochyInstalled === true,
    listenerAccess: row.listenerAccess === true,
    notificationsAllowed: row.notificationsAllowed !== false,
    connection: text(row.connection),
    playback: text(row.playback, 40),
    title: text(row.title),
    artist: text(row.artist),
    source,
    publishStatus: text(row.publishStatus),
  };
}

export function readNativeInfo(): NativeInfo | null {
  const bridge = getNativeBridge();
  if (!bridge) return null;
  try { return parseNativeInfo(bridge.getInfo()); } catch { return null; }
}

/** Calls `callback` whenever the Android app reports a change. Returns an unsubscribe function. */
export function onNativeChange(callback: (info: NativeInfo | null) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = () => callback(readNativeInfo());
  window.addEventListener(NATIVE_EVENT, handler);
  return () => window.removeEventListener(NATIVE_EVENT, handler);
}

/** One plain sentence that says what the phone is doing right now. */
export function describeNativeState(info: NativeInfo): string {
  if (!info.linked) return "Not linked yet. Link this phone to share what you play in Mochy.";
  if (!info.monitoring) return "Linked, but background listening is off.";
  if (!info.mochyInstalled && !info.listenerAccess) return "Mochy Music was not found on this phone.";
  if (info.title) return `${info.playback || "Playing"}: ${info.title}${info.artist ? ` by ${info.artist}` : ""}`;
  return info.connection || "Listening for Mochy.";
}

/** Parses `rgb(...)`, `rgba(...)` and `#rrggbb` into 0-255 channels. */
export function parseCssColor(value: string): [number, number, number] | null {
  const input = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{6})$/.exec(input);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/.exec(input);
  if (!rgb) return null;
  const channels = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  if (channels.some((channel) => channel > 255)) return null;
  return [channels[0], channels[1], channels[2]];
}

export function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

/** Relative luminance (WCAG) in the range 0..1. */
export function luminance([r, g, b]: [number, number, number]): number {
  const linear = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** The colour behind the system bars: the page's theme-color meta tag, else the body background. */
function pageColor(): [number, number, number] | null {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const fromMeta = meta ? parseCssColor(meta.content) : null;
  if (fromMeta) return fromMeta;
  return parseCssColor(getComputedStyle(document.body).backgroundColor);
}

/**
 * Tells the Android app which colour sits behind the system bars, so the status
 * bar and navigation bar match the page and their icons stay readable.
 */
export function syncNativeChrome(): void {
  const bridge = getNativeBridge();
  if (!bridge || typeof document === "undefined") return;
  const color = pageColor();
  if (!color) return;
  try { bridge.setChrome(toHex(color), luminance(color) < 0.4); } catch { /* the shell may be older than this page */ }
}

/** Starts keeping the system bars in sync with the page theme. Returns a cleanup function. */
export function watchNativeChrome(): () => void {
  if (!isNativeApp() || typeof document === "undefined") return () => undefined;
  document.documentElement.classList.add("native-android");
  syncNativeChrome();
  const observer = new MutationObserver(() => syncNativeChrome());
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) observer.observe(meta, { attributes: true, attributeFilter: ["content"] });
  return () => {
    observer.disconnect();
    document.documentElement.classList.remove("native-android");
  };
}
