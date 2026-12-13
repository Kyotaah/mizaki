import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Accessibility, Bell, Check, ChevronLeft, ChevronRight, Database, Globe, Image, KeyRound, Lock,
  MessageCircle, MonitorSmartphone, Music2, Palette, ShieldCheck, Volume2,
} from "lucide-react";
import type { AppSession } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { PageHeader } from "../components/PageHeader";
import { Sheet } from "../components/Sheet";
import { Profile } from "./Profile";
import { haptic } from "../lib/haptics";
import { syncThemeColor } from "../lib/theme";
import "./mochy-presence.css";

type Theme = "dark" | "midnight" | "amoled" | "light";
type Section =
  | "account" | "profile" | "appearance" | "notifications" | "privacy"
  | "chat" | "voice" | "accessibility" | "connections" | "devices" | "storage" | "language" | "moderation";

const sections: { id: Section; label: string; description: string; icon: typeof Palette }[] = [
  { id: "account", label: "Account info", description: "Email, password and account security", icon: ShieldCheck },
  { id: "profile", label: "Profile", description: "Your public identity and appearance", icon: Image },
  { id: "appearance", label: "Appearance", description: "Themes, colors and app effects", icon: Palette },
  { id: "notifications", label: "Notifications", description: "Alerts, mentions and quiet hours", icon: Bell },
  { id: "privacy", label: "Privacy & safety", description: "Your visibility and who can contact you", icon: Lock },
  { id: "chat", label: "Chat & media", description: "Messages, previews and media behavior", icon: MessageCircle },
  { id: "voice", label: "Voice & video", description: "Audio and video preferences", icon: Volume2 },
  { id: "accessibility", label: "Accessibility", description: "Motion, contrast and readable text", icon: Accessibility },
  { id: "connections", label: "Connections", description: "Mochy Music and connected apps", icon: Music2 },
  { id: "devices", label: "Devices & sessions", description: "Manage your signed-in sessions", icon: MonitorSmartphone },
  { id: "storage", label: "Storage & data", description: "Data saver and local preferences", icon: Database },
  { id: "language", label: "Language & region", description: "Language and regional display", icon: Globe },
  { id: "moderation", label: "Media review", description: "Owner/Admin profile media moderation", icon: ShieldCheck },
];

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

type MochyVisibility = "everyone" | "friends" | "nobody";
type MochySettings = { enabled: boolean; visibility: MochyVisibility; connected: boolean; deviceName: string | null; lastSeenAt: string | null };
type MochyPresenceDiagnostic = { trackTitle: string; artist: string; album: string; playbackState: string; updatedAt: string | null; expiresAt: string | null };
type MochyApiResult = { error?: string; enabled?: boolean; visibility?: MochyVisibility; connected?: boolean; deviceName?: string | null; lastSeenAt?: string | null; presence?: MochyPresenceDiagnostic | null; code?: string; expiresAt?: string };

type PresenceDevice = { id: string; sourceKey: string; deviceName: string; lastSeenAt: string };
type PresenceSettingsState = { enabled: boolean; visibility: MochyVisibility; devices: PresenceDevice[] };
type PresenceApiResult = {
  error?: string;
  enabled?: boolean;
  visibility?: MochyVisibility;
  devices?: PresenceDevice[];
  code?: string;
  expiresAt?: string;
  accepted?: boolean;
  reason?: string;
  success?: boolean;
};


type PendingMediaReview = {
  id: string;
  user_id: string;
  media_type: "avatar" | "banner";
  mime_type: string;
  size_bytes: number;
  created_at: string;
  previewUrl: string | null;
};

type Preferences = {
  dmNotifications: boolean;
  serverMentions: boolean;
  quietHours: boolean;
  allowDirectMessages: boolean;
  allowFriendRequests: boolean;
  showGameActivity: boolean;
  autoplayGifs: boolean;
  autoplayVideos: boolean;
  linkPreviews: boolean;
  compactChat: boolean;
  voiceInputEnabled: boolean;
  pushToTalk: boolean;
  highContrast: boolean;
  largerText: boolean;
  dataSaver: boolean;
};

const DEFAULT_PREFERENCES: Preferences = {
  dmNotifications: true,
  serverMentions: true,
  quietHours: false,
  allowDirectMessages: true,
  allowFriendRequests: true,
  showGameActivity: true,
  autoplayGifs: true,
  autoplayVideos: false,
  linkPreviews: true,
  compactChat: false,
  voiceInputEnabled: true,
  pushToTalk: false,
  highContrast: false,
  largerText: false,
  dataSaver: false,
};

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* The current visit still uses the new preference. */ }
}

function readPreferences(): Preferences {
  try {
    const parsed = JSON.parse(read("mizaki-settings-preferences") || "{}") as Partial<Preferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 0) return "••••••••";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local.slice(0, 2)}*******@${domain}`;
}

function SettingSwitch({ label, detail, checked, onChange }: {
  label: string; detail: string; checked: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <div className="settings-row">
      <div className="settings-row-copy"><b>{label}</b><small>{detail}</small></div>
      <button type="button" role="switch" aria-label={label} aria-checked={checked}
        className={checked ? "settings-switch on" : "settings-switch"} onClick={() => onChange(!checked)}>
        <i />
      </button>
    </div>
  );
}

function SettingGroup({ children }: { children: ReactNode }) {
  return <div className="group settings-group">{children}</div>;
}

export function Settings({ session }: { session: AppSession }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const hasExplicitSection = sections.some((item) => item.id === searchParams.get("section"));
  const selected = (hasExplicitSection ? searchParams.get("section") : "account") as Section;
  const activeSection = sections.find((item) => item.id === selected) ?? sections[0];
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = read("mizaki-theme");
    return themes.some((item) => item.id === saved) ? saved as Theme : "dark";
  });
  const [accent, setAccent] = useState(() => read("mizaki-accent") || accents[0].value);
  const [reducedMotion, setReducedMotion] = useState(() => read("mizaki-reduced-motion") === "true");
  const [glassEffects, setGlassEffects] = useState(() => read("mizaki-glass-effects") !== "false");
  const [preferences, setPreferences] = useState<Preferences>(readPreferences);
  const [notice, setNotice] = useState("");
  const [emailChangedAt, setEmailChangedAt] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [cooldownReady, setCooldownReady] = useState(session.demo);
  const [cooldownError, setCooldownError] = useState(false);
  const [emailSheet, setEmailSheet] = useState(false);
  const [passwordSheet, setPasswordSheet] = useState(false);
  const [emailPassword, setEmailPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [securityError, setSecurityError] = useState("");
  const [securityBusy, setSecurityBusy] = useState(false);
  const [sessionsNotice, setSessionsNotice] = useState("");
  const [storageSheet, setStorageSheet] = useState(false);
  const [language, setLanguage] = useState(() => read("mizaki-language") || "en");
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingMediaReview[]>([]);
  const [mediaReviewError, setMediaReviewError] = useState("");
  const [mediaReviewBusy, setMediaReviewBusy] = useState<string | null>(null);
  const [mochySettings, setMochySettings] = useState<MochySettings>({ enabled: false, visibility: "friends", connected: false, deviceName: null, lastSeenAt: null });
  const [mochyPairingCode, setMochyPairingCode] = useState("");
  const [mochyPairingExpiresAt, setMochyPairingExpiresAt] = useState<string | null>(null);
  const [mochyPairingStartedAt, setMochyPairingStartedAt] = useState<string | null>(null);
  const [mochyError, setMochyError] = useState("");
  const [mochyNotice, setMochyNotice] = useState("");
  const [mochyBusy, setMochyBusy] = useState(false);
  const [mochyPresenceDiagnostic, setMochyPresenceDiagnostic] = useState<MochyPresenceDiagnostic | null>(null);
  const [presenceSettings, setPresenceSettings] = useState<PresenceSettingsState>({ enabled: false, visibility: "friends", devices: [] });
  const [presencePairingCode, setPresencePairingCode] = useState("");
  const [presencePairingExpiresAt, setPresencePairingExpiresAt] = useState<string | null>(null);
  const [presenceError, setPresenceError] = useState("");
  const [presenceNotice, setPresenceNotice] = useState("");
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [presenceCustomTitle, setPresenceCustomTitle] = useState("");
  const [presenceCustomDetails, setPresenceCustomDetails] = useState("");


  useEffect(() => {
    if (session.demo || !supabase) {
      setIsAdmin(false);
      return;
    }
    let alive = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const response = await fetch("/api/admin/me", { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json() as { authorized?: boolean };
        if (alive) setIsAdmin(Boolean(response.ok && result.authorized));
      } catch {
        if (alive) setIsAdmin(false);
      }
    });
    return () => { alive = false; };
  }, [session.demo, session.user.id]);

  useEffect(() => {
    const client = supabase;
    if (selected !== "connections" || session.demo || !client) return;
    let alive = true;
    let busy = false;
    const loadMochyStatus = async () => {
      if (!alive || busy) return;
      busy = true;
      try {
        const { data } = await client.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("Your session expired. Sign in again.");
        const response = await fetch("/api/mochy/settings", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json() as MochyApiResult;
        if (!response.ok) throw new Error(result.error || "Could not load Mochy settings.");
        if (!alive) return;
        setMochySettings({
          enabled: Boolean(result.enabled),
          visibility: result.visibility || "friends",
          connected: Boolean(result.connected),
          deviceName: result.deviceName ?? null,
          lastSeenAt: result.lastSeenAt ?? null,
        });
        setMochyPresenceDiagnostic(result.presence ?? null);
      } catch (error) {
        if (alive) setMochyError(error instanceof Error ? error.message : "Could not load Mochy settings.");
      } finally {
        busy = false;
      }
    };
    void loadMochyStatus();
    const timer = window.setInterval(() => void loadMochyStatus(), 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [selected, session.demo, session.user.id]);

  useEffect(() => {
    const client = supabase;
    if (selected !== "connections" || session.demo || !client) return;
    let alive = true;
    let busy = false;
    const loadPresenceStatus = async () => {
      if (!alive || busy) return;
      if (presencePairingExpiresAt && Date.now() >= new Date(presencePairingExpiresAt).getTime()) {
        setPresencePairingCode("");
        setPresencePairingExpiresAt(null);
        setPresenceNotice("The game integration pairing code expired. Generate a new one to connect.");
      }
      busy = true;
      try {
        const { data } = await client.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error("Your session expired. Sign in again.");
        const response = await fetch("/api/presence/settings", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json() as PresenceApiResult;
        if (!response.ok) throw new Error(result.error || "Could not load Rich Presence settings.");
        if (!alive) return;
        setPresenceSettings({
          enabled: Boolean(result.enabled),
          visibility: result.visibility || "friends",
          devices: result.devices || [],
        });
      } catch (error) {
        if (alive) setPresenceError(error instanceof Error ? error.message : "Could not load Rich Presence settings.");
      } finally {
        busy = false;
      }
    };
    void loadPresenceStatus();
    const timer = window.setInterval(() => void loadPresenceStatus(), presencePairingCode ? 4_000 : 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [selected, session.demo, session.user.id, presencePairingCode, presencePairingExpiresAt]);

  useEffect(() => {
    const client = supabase;
    if (selected !== "connections" || session.demo || !client || !mochyPairingCode || !mochyPairingStartedAt) return;
    let alive = true;
    let busy = false;
    const pollConnection = async () => {
      if (busy || !alive) return;
      if (mochyPairingExpiresAt && Date.now() >= new Date(mochyPairingExpiresAt).getTime()) {
        setMochyPairingCode("");
        setMochyPairingExpiresAt(null);
        setMochyPairingStartedAt(null);
        setMochyNotice("The pairing code expired. Generate a new one to link your phone.");
        return;
      }
      busy = true;
      try {
        const { data } = await client.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const response = await fetch("/api/mochy/settings", { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json() as MochyApiResult;
        if (!response.ok || !alive) return;
        const linkedAfterCode = Boolean(result.connected && result.lastSeenAt &&
          new Date(result.lastSeenAt).getTime() >= new Date(mochyPairingStartedAt).getTime());
        if (linkedAfterCode) {
          setMochySettings({
            enabled: Boolean(result.enabled),
            visibility: result.visibility || "friends",
            connected: true,
            deviceName: result.deviceName ?? null,
            lastSeenAt: result.lastSeenAt ?? null,
          });
          setMochyPairingCode("");
          setMochyPairingExpiresAt(null);
          setMochyPairingStartedAt(null);
          setMochyNotice("Your Android companion is linked. Turn on listening activity sharing when you're ready.");
        }
      } catch {
        // Keep polling quietly; the user can still paste the code in the companion.
      } finally {
        busy = false;
      }
    };
    void pollConnection();
    const timer = window.setInterval(() => void pollConnection(), 4_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [selected, session.demo, session.user.id, mochyPairingCode, mochyPairingExpiresAt, mochyPairingStartedAt]);

  async function callMochyApi(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<MochyApiResult> {
    if (!supabase) throw new Error("MIZAKI authentication is unavailable.");
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your session expired. Sign in again.");
    const response = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json() as MochyApiResult;
    if (!response.ok) throw new Error(result.error || "The Mochy request could not be completed.");
    return result;
  }

  async function callPresenceApi(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<PresenceApiResult> {
    if (!supabase) throw new Error("MIZAKI authentication is unavailable.");
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Your session expired. Sign in again.");
    const response = await fetch(path, {
      method,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json() as PresenceApiResult;
    if (!response.ok) throw new Error(result.error || "The Rich Presence request could not be completed.");
    return result;
  }

  async function savePresenceSettings(next: PresenceSettingsState) {
    if (presenceBusy) return;
    setPresenceBusy(true);
    setPresenceError("");
    setPresenceNotice("");
    try {
      const result = await callPresenceApi("/api/presence/settings", "PUT", {
        enabled: next.enabled,
        visibility: next.visibility,
      });
      setPresenceSettings((current) => ({ ...current, enabled: Boolean(result.enabled), visibility: result.visibility || next.visibility }));
      if (!next.enabled) {
        setMochySettings((current) => ({ ...current, enabled: false }));
        setMochyPresenceDiagnostic(null);
      }
      setPresenceNotice(next.enabled ? "MIZAKI activity sharing is enabled." : "Activity sharing is off. Current activity has been cleared.");
    } catch (error) {
      setPresenceError(error instanceof Error ? error.message : "Could not save Rich Presence settings.");
    } finally {
      setPresenceBusy(false);
    }
  }

  async function createPresencePairingCode() {
    if (presenceBusy) return;
    setPresenceBusy(true);
    setPresenceError("");
    setPresenceNotice("");
    try {
      const result = await callPresenceApi("/api/presence/pairing", "POST", { sourceKey: "game-sdk" });
      setPresencePairingCode(result.code || "");
      setPresencePairingExpiresAt(result.expiresAt || null);
      setPresenceNotice("One-time code created. Enter it in your supported game integration.");
    } catch (error) {
      setPresenceError(error instanceof Error ? error.message : "Could not create a game integration code.");
    } finally {
      setPresenceBusy(false);
    }
  }

  async function publishPresenceStatus() {
    if (presenceBusy) return;
    if (!presenceCustomTitle.trim()) {
      setPresenceError("Enter a custom activity first.");
      return;
    }
    setPresenceBusy(true);
    setPresenceError("");
    setPresenceNotice("");
    try {
      const result = await callPresenceApi("/api/presence/activity", "PUT", {
        sourceKey: "manual",
        activityKey: "status",
        activityType: "custom",
        appId: "",
        appName: "Custom status",
        details: presenceCustomTitle.trim(),
        state: presenceCustomDetails.trim(),
        startedAt: new Date().toISOString(),
      });
      if (result.accepted === false) throw new Error("Turn on MIZAKI activity sharing first.");
      setPresenceNotice("Custom activity published.");
    } catch (error) {
      setPresenceError(error instanceof Error ? error.message : "Could not publish custom activity.");
    } finally {
      setPresenceBusy(false);
    }
  }

  async function clearPresenceStatus() {
    if (presenceBusy) return;
    setPresenceBusy(true);
    setPresenceError("");
    setPresenceNotice("");
    try {
      await callPresenceApi("/api/presence/activity?sourceKey=manual&activityKey=status", "DELETE");
      setPresenceNotice("Custom activity cleared.");
    } catch (error) {
      setPresenceError(error instanceof Error ? error.message : "Could not clear custom activity.");
    } finally {
      setPresenceBusy(false);
    }
  }

  async function revokePresenceDevice(device: PresenceDevice) {
    if (presenceBusy) return;
    setPresenceBusy(true);
    setPresenceError("");
    setPresenceNotice("");
    try {
      await callPresenceApi(`/api/presence/devices?id=${encodeURIComponent(device.id)}`, "DELETE");
      setPresenceSettings((current) => ({ ...current, devices: current.devices.filter((item) => item.id !== device.id) }));
      setPresenceNotice(`${device.deviceName} has been disconnected.`);
    } catch (error) {
      setPresenceError(error instanceof Error ? error.message : "Could not revoke the integration.");
    } finally {
      setPresenceBusy(false);
    }
  }

  async function createMochyPairingCode() {
    if (mochyBusy) return;
    setMochyBusy(true);
    setMochyError("");
    setMochyNotice("");
    try {
      const result = await callMochyApi("/api/mochy/pairing", "POST", {});
      setMochyPairingCode(result.code || "");
      setMochyPairingExpiresAt(result.expiresAt || null);
      setMochyPairingStartedAt(new Date(Date.now() - 1_000).toISOString());
      setMochyNotice("Pairing code created. Enter it in the MIZAKI Mochy Bridge app.");
    } catch (error) {
      setMochyError(error instanceof Error ? error.message : "Could not create a pairing code.");
    } finally {
      setMochyBusy(false);
    }
  }

  async function saveMochySettings(next: MochySettings) {
    if (mochyBusy) return;
    setMochyBusy(true);
    setMochyError("");
    setMochyNotice("");
    try {
      const result = await callMochyApi("/api/mochy/settings", "PUT", {
        enabled: next.enabled,
        visibility: next.visibility,
      });
      setMochySettings((current) => ({ ...current, enabled: Boolean(result.enabled), visibility: result.visibility || next.visibility }));
      setMochyNotice(next.enabled ? "Mochy listening activity sharing is enabled." : "Mochy listening activity sharing is paused.");
    } catch (error) {
      setMochyError(error instanceof Error ? error.message : "Could not save Mochy settings.");
    } finally {
      setMochyBusy(false);
    }
  }

  async function disconnectMochy() {
    if (mochyBusy) return;
    setMochyBusy(true);
    setMochyError("");
    setMochyNotice("");
    try {
      await callMochyApi("/api/mochy/connection", "DELETE");
      setMochySettings((current) => ({ ...current, enabled: false, connected: false, deviceName: null, lastSeenAt: null }));
      setMochyPairingCode("");
      setMochyPairingExpiresAt(null);
      setMochyPairingStartedAt(null);
      setMochyNotice("Mochy Bridge disconnected. Its old device token has been revoked.");
    } catch (error) {
      setMochyError(error instanceof Error ? error.message : "Could not disconnect Mochy Bridge.");
    } finally {
      setMochyBusy(false);
    }
  }

  useEffect(() => {
    if (selected !== "moderation" || !isAdmin || !supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      const token = data.session?.access_token;
      if (!token) return;
      try {
        const response = await fetch("/api/admin/profile-media-reviews", { headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json() as { items?: PendingMediaReview[]; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load media reviews.");
        if (alive) { setPendingMedia(result.items || []); setMediaReviewError(""); }
      } catch (error) {
        if (alive) setMediaReviewError(error instanceof Error ? error.message : "Could not load media reviews.");
      }
    });
    return () => { alive = false; };
  }, [selected, isAdmin]);

  async function decideMediaReview(item: PendingMediaReview, decision: "approve" | "reject") {
    if (!supabase || mediaReviewBusy) return;
    setMediaReviewBusy(item.id);
    setMediaReviewError("");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your admin session expired. Sign in again.");
      const response = await fetch(`/api/admin/profile-media-reviews/${item.id}/decision`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not save the moderation decision.");
      setPendingMedia((current) => current.filter((entry) => entry.id !== item.id));
    } catch (error) {
      setMediaReviewError(error instanceof Error ? error.message : "Could not save the moderation decision.");
    } finally {
      setMediaReviewBusy(null);
    }
  }

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    syncThemeColor(theme);
    root.style.setProperty("--accent", accent);
    root.dataset.reducedMotion = String(reducedMotion);
    root.dataset.glassEffects = String(glassEffects);
    root.dataset.highContrast = String(preferences.highContrast);
    root.dataset.largeText = String(preferences.largerText);
    root.dataset.dataSaver = String(preferences.dataSaver);
    save("mizaki-theme", theme);
    save("mizaki-accent", accent);
    save("mizaki-reduced-motion", String(reducedMotion));
    save("mizaki-glass-effects", String(glassEffects));
    save("mizaki-settings-preferences", JSON.stringify(preferences));
  }, [theme, accent, reducedMotion, glassEffects, preferences]);

  useEffect(() => {
    if (session.demo || !supabase) {
      setEmailVerified(false);
      return;
    }
    let alive = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (alive) setEmailVerified(Boolean(data.user?.email_confirmed_at));
    }).catch(() => alive && setEmailVerified(false));
    return () => { alive = false; };
  }, [session.demo, session.user.id]);

  useEffect(() => {
    if (session.demo || !supabase) {
      setCooldownReady(true);
      return;
    }
    let alive = true;
    void supabase.from("profiles").select("email_changed_at").eq("id", session.user.id).maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          setCooldownReady(false);
          setCooldownError(true);
          return;
        }
        setEmailChangedAt((data as { email_changed_at?: string | null } | null)?.email_changed_at ?? null);
        setCooldownError(false);
        setCooldownReady(true);
      })
      ;
    return () => { alive = false; };
  }, [session.demo, session.user.id]);

  const cooldownUntil = useMemo(() => {
    if (!emailChangedAt) return null;
    const date = new Date(new Date(emailChangedAt).getTime() + 30 * 24 * 60 * 60 * 1000);
    return Number.isFinite(date.getTime()) ? date : null;
  }, [emailChangedAt]);
  const inEmailCooldown = Boolean(cooldownUntil && cooldownUntil.getTime() > Date.now());
  const accentName = accents.find((item) => item.value === accent)?.name ?? "Custom";

  function updatePreference(key: keyof Preferences, value: boolean) {
    setPreferences((current) => ({ ...current, [key]: value }));
    haptic(8);
  }

  function openEmailSheet() {
    setSecurityError("");
    setEmailPassword("");
    setNewEmail("");
    setEmailSheet(true);
  }

  async function submitEmailChange(event: FormEvent) {
    event.preventDefault();
    if (!supabase || session.demo || !session.user.email) {
      setSecurityError("Account email changes are unavailable in Preview mode.");
      return;
    }
    if (!cooldownReady) {
      setSecurityError("MIZAKI could not verify the email cooldown. Refresh Settings after applying the database update.");
      return;
    }
    if (inEmailCooldown) {
      setSecurityError("Your email address is still in its 30-day cooldown.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      setSecurityError("Enter a valid new email address.");
      return;
    }
    setSecurityBusy(true);
    setSecurityError("");
    try {
      const verified = await supabase.auth.signInWithPassword({ email: session.user.email, password: emailPassword });
      if (verified.error) throw new Error("Your current password is incorrect.");
      const result = await supabase.auth.updateUser({ email: newEmail.trim() });
      if (result.error) throw result.error;
      setEmailSheet(false);
      setNotice("Email change requested. Check your current and new email inboxes for confirmation links.");
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : "Could not request an email change.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function submitPasswordChange(event: FormEvent) {
    event.preventDefault();
    if (!supabase || session.demo || !session.user.email) {
      setSecurityError("Password changes are unavailable in Preview mode.");
      return;
    }
    if (newPassword.length < 8) {
      setSecurityError("Use at least 8 characters for your new password.");
      return;
    }
    if (newPassword !== passwordConfirm) {
      setSecurityError("The new passwords do not match.");
      return;
    }
    setSecurityBusy(true);
    setSecurityError("");
    try {
      const verified = await supabase.auth.signInWithPassword({ email: session.user.email, password: emailPassword });
      if (verified.error) throw new Error("Your current password is incorrect.");
      const result = await supabase.auth.updateUser({ password: newPassword });
      if (result.error) throw result.error;
      setPasswordSheet(false);
      setEmailPassword("");
      setNewPassword("");
      setPasswordConfirm("");
      setNotice("Your password has been updated.");
    } catch (error) {
      setSecurityError(error instanceof Error ? error.message : "Could not update your password.");
    } finally {
      setSecurityBusy(false);
    }
  }

  async function signOutOtherSessions() {
    if (!supabase || session.demo) return;
    setSessionsNotice("");
    const result = await supabase.auth.signOut({ scope: "others" });
    setSessionsNotice(result.error ? result.error.message : "Other sessions have been signed out.");
  }

  function clearLocalPreferences() {
    for (const key of [
      "mizaki-theme", "mizaki-accent", "mizaki-reduced-motion", "mizaki-glass-effects",
      "mizaki-settings-preferences", "mizaki-language",
    ]) {
      try { localStorage.removeItem(key); } catch { /* Ignore blocked storage. */ }
    }
    setTheme("dark");
    setAccent(accents[0].value);
    setReducedMotion(false);
    setGlassEffects(true);
    setPreferences(DEFAULT_PREFERENCES);
    setLanguage("en");
    setStorageSheet(false);
    setNotice("MIZAKI's local preferences have been reset.");
  }

  function renderContent() {
    switch (selected) {
      case "account":
        return (
          <div className="settings-content-stack">
            <div className="settings-info-card">
              <div className="settings-info-heading"><span className="tile tile-green"><ShieldCheck size={17} /></span><div><b>Account information</b><small>Private credentials. Only you can manage these.</small></div><span className="chip chip-green">Protected</span></div>
              <div className="settings-account-line">
                <div><b>Email address</b><span>{session.user.email ? maskEmail(session.user.email) : "Not available"}</span></div>
                <span className={emailVerified ? "chip chip-green" : "chip"}>{session.demo ? "Preview" : emailVerified ? "Verified" : "Unverified"}</span>
              </div>
              <button type="button" className="btn btn-tinted settings-inline-action" disabled={session.demo || !cooldownReady || inEmailCooldown} onClick={openEmailSheet}>
                Change email
                <ChevronRight size={16} />
              </button>
              {session.demo && <p className="settings-helper">Preview mode has no real email account.</p>}
              {!session.demo && !cooldownReady && !cooldownError && <p className="settings-helper">Loading your email security status…</p>}
              {!session.demo && cooldownError && <p className="settings-helper">Email changes are locked until the MIZAKI account-security database update is available.</p>}
              {inEmailCooldown && cooldownUntil && <p className="settings-helper">Email changes unlock on {cooldownUntil.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}.</p>}
              <div className="settings-account-line password-line">
                <div><b>Password</b><span>••••••••••••</span></div>
                <span className="chip">Private</span>
              </div>
              <button type="button" className="btn btn-tinted settings-inline-action" disabled={session.demo} onClick={() => { setSecurityError(""); setEmailPassword(""); setNewPassword(""); setPasswordConfirm(""); setPasswordSheet(true); }}>
                Reset password
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="banner"><Lock size={18} /><p>Changing your email requires confirmation links to your current and new addresses. After a successful change, the database enforces a 30-day cooldown.</p></div>
            {notice && <div className="banner banner-success" role="status">{notice}</div>}
          </div>
        );
      case "profile":
        return <Profile session={session} embedded />;
      case "appearance":
        return (
          <div className="settings-content-stack">
            <section>
              <h3 className="settings-section-title">App theme</h3>
              <div className="theme-grid" role="group" aria-label="Theme">
                {themes.map((item) => (
                  <button type="button" key={item.id} className={theme === item.id ? "theme-option selected" : "theme-option"}
                    onClick={() => { haptic(6); setTheme(item.id); }} aria-pressed={theme === item.id}>
                    <span className={`theme-preview theme-preview-${item.id}`} aria-hidden="true"><i className="tp-bar" /><i className="tp-card" /><i className="tp-card tp-short" /><i className="tp-dot" /></span>
                    <span className="theme-name">{item.name}<span className="theme-check">{theme === item.id && <Check size={13} strokeWidth={3} />}</span></span>
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h3 className="settings-section-title">Accent color</h3>
              <div className="group settings-accent-group"><div className="settings-accent-options" role="group" aria-label="Accent color">
                {accents.map((item) => <button key={item.value} type="button" className={accent === item.value ? "accent-swatch selected" : "accent-swatch"}
                  style={{ "--swatch": item.value } as CSSProperties} onClick={() => { haptic(6); setAccent(item.value); }} aria-label={item.name} aria-pressed={accent === item.value}><Check size={16} strokeWidth={3} /></button>)}
              </div></div>
              <p className="settings-helper">{accentName} is used for buttons, links and highlights. Your Profile section has a separate free-form editor.</p>
            </section>
            <section>
              <h3 className="settings-section-title">Interface effects</h3>
              <SettingGroup>
                <SettingSwitch label="Glass effects" detail="Frosted, see-through bars and panels." checked={glassEffects} onChange={setGlassEffects} />
                <SettingSwitch label="Reduce motion" detail="Fewer animations and transitions." checked={reducedMotion} onChange={setReducedMotion} />
              </SettingGroup>
            </section>
          </div>
        );
      case "notifications":
        return (
          <SettingGroup>
            <SettingSwitch label="Direct message alerts" detail="Show MIZAKI alerts for new private messages." checked={preferences.dmNotifications} onChange={(v) => updatePreference("dmNotifications", v)} />
            <SettingSwitch label="Server mentions" detail="Prioritize mentions in your servers." checked={preferences.serverMentions} onChange={(v) => updatePreference("serverMentions", v)} />
            <SettingSwitch label="Quiet hours" detail="Mute optional app sounds and notification prompts while enabled." checked={preferences.quietHours} onChange={(v) => updatePreference("quietHours", v)} />
          </SettingGroup>
        );
      case "privacy":
        return (
          <SettingGroup>
            <SettingSwitch label="Allow direct messages" detail="Let other MIZAKI members start a private conversation." checked={preferences.allowDirectMessages} onChange={(v) => updatePreference("allowDirectMessages", v)} />
            <SettingSwitch label="Allow friend requests" detail="Let other members send you friend requests." checked={preferences.allowFriendRequests} onChange={(v) => updatePreference("allowFriendRequests", v)} />
            <SettingSwitch label="Show game activity" detail="Display your connected gaming activity on your profile." checked={preferences.showGameActivity} onChange={(v) => updatePreference("showGameActivity", v)} />
            <p className="settings-helper">These are saved preferences. Privacy enforcement across the chat and public profile APIs will be wired separately before these switches are treated as security controls.</p>
          </SettingGroup>
        );
      case "chat":
        return (
          <SettingGroup>
            <SettingSwitch label="Animated GIFs" detail="Allow animated GIF previews in chat." checked={preferences.autoplayGifs} onChange={(v) => updatePreference("autoplayGifs", v)} />
            <SettingSwitch label="Autoplay videos" detail="Play video attachments automatically." checked={preferences.autoplayVideos} onChange={(v) => updatePreference("autoplayVideos", v)} />
            <SettingSwitch label="Link previews" detail="Show rich previews for supported links." checked={preferences.linkPreviews} onChange={(v) => updatePreference("linkPreviews", v)} />
            <SettingSwitch label="Compact messages" detail="Use tighter spacing in message lists." checked={preferences.compactChat} onChange={(v) => updatePreference("compactChat", v)} />
          </SettingGroup>
        );
      case "voice":
        return (
          <SettingGroup>
            <SettingSwitch label="Voice note controls" detail="Show voice note recording controls when supported." checked={preferences.voiceInputEnabled} onChange={(v) => updatePreference("voiceInputEnabled", v)} />
            <SettingSwitch label="Push-to-talk preference" detail="Remember push-to-talk as your preferred voice mode." checked={preferences.pushToTalk} onChange={(v) => updatePreference("pushToTalk", v)} />
            <div className="settings-row"><div className="settings-row-copy"><b>Device permissions</b><small>Microphone and camera access are requested only when you use a feature that needs them.</small></div><span className="chip">On demand</span></div>
          </SettingGroup>
        );
      case "accessibility":
        return (
          <SettingGroup>
            <SettingSwitch label="Reduce motion" detail="Minimize app animations and transitions." checked={reducedMotion} onChange={setReducedMotion} />
            <SettingSwitch label="High contrast" detail="Strengthen borders and text separation." checked={preferences.highContrast} onChange={(v) => updatePreference("highContrast", v)} />
            <SettingSwitch label="Larger text" detail="Increase app interface text size." checked={preferences.largerText} onChange={(v) => updatePreference("largerText", v)} />
          </SettingGroup>
        );
      case "connections":
        return (
          <div className="settings-content-stack mochy-settings">
            {session.demo ? (
              <div className="empty"><b>Sign in to connect Mochy Music</b><p>Rich Presence is linked to your MIZAKI account.</p></div>
            ) : (
              <>
                {presenceError && <div className="banner banner-error" role="alert">{presenceError}</div>}
                {presenceNotice && <div className="banner" role="status">{presenceNotice}</div>}
                <SettingGroup>
                  <div className="settings-row">
                    <div className="settings-row-copy">
                      <b>MIZAKI Rich Presence</b>
                      <small>One privacy control for supported games, apps, Mochy Music and custom activity across MIZAKI.</small>
                    </div>
                    <span className={presenceSettings.enabled ? "chip chip-green" : "chip"}>{presenceSettings.enabled ? "Sharing on" : "Sharing off"}</span>
                  </div>
                  <SettingSwitch
                    label="Share activity"
                    detail="Sharing is off by default. Turn it off to clear all current app, game, music and custom activity."
                    checked={presenceSettings.enabled}
                    onChange={(enabled) => void savePresenceSettings({ ...presenceSettings, enabled })}
                  />
                  <div className="settings-row mochy-visibility-row">
                    <div className="settings-row-copy"><b>Who can see your activity?</b><small>Applies to all activity cards, including the legacy Mochy music card.</small></div>
                  </div>
                  <div className="mochy-visibility-options" role="group" aria-label="Activity presence visibility">
                    {(["everyone", "friends", "nobody"] as MochyVisibility[]).map((visibility) => (
                      <button key={visibility} type="button"
                        className={presenceSettings.visibility === visibility ? "mochy-visibility-option active" : "mochy-visibility-option"}
                        aria-pressed={presenceSettings.visibility === visibility}
                        disabled={presenceBusy}
                        onClick={() => void savePresenceSettings({ ...presenceSettings, visibility })}>
                        {visibility === "everyone" ? "Everyone" : visibility === "friends" ? "Friends" : "Nobody"}
                      </button>
                    ))}
                  </div>
                </SettingGroup>
                <SettingGroup>
                  <div className="settings-row">
                    <div className="settings-row-copy">
                      <b>Connect a supported game or app</b>
                      <small>Generate a one-time pairing code for a game integration. Your MIZAKI password and browser session are never shared.</small>
                    </div>
                    <button type="button" className="btn btn-tinted btn-sm" disabled={presenceBusy || !presenceSettings.enabled}
                      onClick={() => void createPresencePairingCode()}>
                      {presenceBusy ? "Please wait…" : "Generate code"}
                    </button>
                  </div>
                  {presencePairingCode && (
                    <div className="mochy-pairing-code">
                      <span>GAME / APP PAIRING CODE</span>
                      <strong>{presencePairingCode}</strong>
                      <small>{presencePairingExpiresAt ? `Expires ${new Date(presencePairingExpiresAt).toLocaleTimeString()}` : "Expires in 5 minutes"} · Use once in the supported integration.</small>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                        const clipboard = navigator.clipboard;
                        if (!clipboard) { setPresenceError("Clipboard is unavailable. Select and copy the code instead."); return; }
                        void clipboard.writeText(presencePairingCode)
                          .then(() => setPresenceNotice("Game integration code copied."))
                          .catch(() => setPresenceError("Clipboard is unavailable. Select and copy the code instead."));
                      }}>Copy code</button>
                    </div>
                  )}
                  {presenceSettings.devices.length > 0 ? presenceSettings.devices.map((device) => (
                    <div className="settings-row" key={device.id}>
                      <div className="settings-row-copy"><b>{device.deviceName}</b><small>Game integration · Last contact {new Date(device.lastSeenAt).toLocaleString()}</small></div>
                      <button type="button" className="btn btn-danger btn-sm" disabled={presenceBusy}
                        onClick={() => void revokePresenceDevice(device)}>Revoke</button>
                    </div>
                  )) : <p className="settings-helper">No game integrations are linked yet.</p>}
                </SettingGroup>
                <SettingGroup>
                  <div className="settings-row">
                    <div className="settings-row-copy"><b>Custom activity</b><small>Set a manual status when an app does not provide an integration.</small></div>
                    <span className="chip">Manual</span>
                  </div>
                  <label className="field-label" htmlFor="presence-custom-title">Activity</label>
                  <input id="presence-custom-title" className="text-input" maxLength={180} value={presenceCustomTitle}
                    onChange={(event) => setPresenceCustomTitle(event.target.value)} placeholder="For example, Playing with friends" />
                  <label className="field-label" htmlFor="presence-custom-details">Details</label>
                  <input id="presence-custom-details" className="text-input" maxLength={120} value={presenceCustomDetails}
                    onChange={(event) => setPresenceCustomDetails(event.target.value)} placeholder="Optional details" />
                  <div className="settings-row">
                    <button type="button" className="btn btn-primary btn-sm" disabled={presenceBusy || !presenceSettings.enabled}
                      onClick={() => void publishPresenceStatus()}>Set activity</button>
                    <button type="button" className="btn btn-tinted btn-sm" disabled={presenceBusy}
                      onClick={() => void clearPresenceStatus()}>Clear</button>
                  </div>
                </SettingGroup>
                {mochyError && <div className="banner banner-error" role="alert">{mochyError}</div>}
                {mochyNotice && <div className="banner" role="status">{mochyNotice}</div>}
                <SettingGroup>
                  <div className="settings-row">
                    <div className="settings-row-copy"><b>Mochy Music Rich Presence</b><small>Show the song playing in Mochy on your MIZAKI public profile.</small></div>
                    <span className={mochySettings.connected ? "chip chip-green" : "chip"}>{mochySettings.connected ? "Linked" : "Not linked"}</span>
                  </div>
                  <SettingSwitch
                    label="Share listening activity"
                    detail="Only the track title, artist, album and playback state are shared. Turn this off at any time."
                    checked={mochySettings.enabled}
                    onChange={(enabled) => void saveMochySettings({ ...mochySettings, enabled })}
                  />
                  <div className="settings-row mochy-visibility-row">
                    <div className="settings-row-copy"><b>Who can see it?</b><small>Everyone, accepted MIZAKI friends, or nobody.</small></div>
                  </div>
                  <div className="mochy-visibility-options" role="group" aria-label="Mochy presence visibility">
                    {(["everyone", "friends", "nobody"] as MochyVisibility[]).map((visibility) => (
                      <button key={visibility} type="button"
                        className={mochySettings.visibility === visibility ? "mochy-visibility-option active" : "mochy-visibility-option"}
                        aria-pressed={mochySettings.visibility === visibility}
                        disabled={mochyBusy}
                        onClick={() => void saveMochySettings({ ...mochySettings, visibility })}>
                        {visibility === "everyone" ? "Everyone" : visibility === "friends" ? "Friends" : "Nobody"}
                      </button>
                    ))}
                  </div>
                </SettingGroup>
                <SettingGroup>
                  <div className="settings-row mochy-sync-diagnostic">
                    <div className="settings-row-copy">
                      <b>MIZAKI upload status</b>
                      <small>
                        {mochyPresenceDiagnostic
                          ? `${mochyPresenceDiagnostic.trackTitle}${mochyPresenceDiagnostic.artist ? ` · ${mochyPresenceDiagnostic.artist}` : ""} · last update ${mochyPresenceDiagnostic.updatedAt ? new Date(mochyPresenceDiagnostic.updatedAt).toLocaleTimeString() : "unknown"}`
                          : mochySettings.enabled
                            ? "No track update has reached MIZAKI yet. Keep Mochy playing and check the bridge upload status."
                            : "Sharing is currently off, so MIZAKI is not receiving song details."}
                      </small>
                    </div>
                    <span className={mochyPresenceDiagnostic && mochyPresenceDiagnostic.expiresAt && new Date(mochyPresenceDiagnostic.expiresAt).getTime() > Date.now() ? "chip chip-green" : "chip"}>
                      {mochyPresenceDiagnostic && mochyPresenceDiagnostic.expiresAt && new Date(mochyPresenceDiagnostic.expiresAt).getTime() > Date.now() ? "Received" : "No live update"}
                    </span>
                  </div>
                </SettingGroup>
                <SettingGroup>
                  <div className="settings-row">
                    <div className="settings-row-copy">
                      <b>Android companion</b>
                      <small>{mochySettings.connected
                        ? `Linked to ${mochySettings.deviceName || "an Android device"}${mochySettings.lastSeenAt ? ` · Last contact ${new Date(mochySettings.lastSeenAt).toLocaleString()}` : ""}`
                        : "Link your phone so it can read Mochy's background playback session."}</small>
                    </div>
                    <button type="button" className="btn btn-tinted btn-sm" disabled={mochyBusy} onClick={() => void createMochyPairingCode()}>
                      {mochyBusy ? "Please wait…" : "Generate pairing code"}
                    </button>
                  </div>
                  {mochyPairingCode && (
                    <div className="mochy-pairing-code">
                      <span>ONE-TIME PAIRING CODE</span>
                      <strong>{mochyPairingCode}</strong>
                      <small>{mochyPairingExpiresAt ? `Expires ${new Date(mochyPairingExpiresAt).toLocaleTimeString()}` : "Expires in 5 minutes"} · Enter this in the MIZAKI Mochy Bridge app.</small>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                        const clipboard = navigator.clipboard;
                        if (!clipboard) {
                          setMochyError("Clipboard access was unavailable. Select and copy the code instead.");
                          return;
                        }
                        void clipboard.writeText(mochyPairingCode)
                          .then(() => setMochyNotice("Pairing code copied."))
                          .catch(() => setMochyError("Clipboard access was unavailable. Select and copy the code instead."));
                      }}>Copy code</button>
                    </div>
                  )}
                  {mochySettings.connected && (
                    <div className="settings-row">
                      <div className="settings-row-copy"><b>Remove this connection</b><small>Revokes the companion token and clears the current listening status.</small></div>
                      <button type="button" className="btn btn-danger btn-sm" disabled={mochyBusy} onClick={() => void disconnectMochy()}>Disconnect</button>
                    </div>
                  )}
                </SettingGroup>
                <p className="settings-helper">The Android companion uses a one-time code to link. MIZAKI stores only a hash of its revocable device token; your Supabase session and Mochy/Discord login tokens are never copied into the companion.</p>
              </>
            )}
          </div>
        );
      case "devices":
        return (
          <div className="settings-content-stack">
            <SettingGroup>
              <div className="settings-row"><div className="settings-row-copy"><b>This device</b><small>Current signed-in session</small></div><span className="chip chip-green">Active now</span></div>
              <div className="settings-row"><div className="settings-row-copy"><b>Other sessions</b><small>Sign out of other devices connected to this account.</small></div><button type="button" className="btn btn-tinted btn-sm" disabled={session.demo} onClick={() => void signOutOtherSessions()}>Sign out others</button></div>
            </SettingGroup>
            {sessionsNotice && <div className="banner" role="status">{sessionsNotice}</div>}
            <p className="settings-helper">MIZAKI does not display device IP addresses or sensitive session tokens.</p>
          </div>
        );
      case "storage":
        return (
          <div className="settings-content-stack">
            <SettingGroup>
              <SettingSwitch label="Data saver" detail="Prefer lighter media previews and reduce automatic loading." checked={preferences.dataSaver} onChange={(v) => updatePreference("dataSaver", v)} />
              <div className="settings-row"><div className="settings-row-copy"><b>Reset local preferences</b><small>Restore MIZAKI theme, language and interface toggles on this device.</small></div><button type="button" className="btn btn-danger btn-sm" onClick={() => setStorageSheet(true)}>Reset</button></div>
            </SettingGroup>
          </div>
        );
      case "moderation":
        return (
          <div className="settings-content-stack">
            <div className="banner"><ShieldCheck size={18} /><p>New avatar and banner uploads remain private until an Owner/Admin checks the image or animated GIF and approves it. This is a human review gate, not an automated image classifier.</p></div>
            {mediaReviewError && <div className="banner banner-error" role="alert">{mediaReviewError}</div>}
            {!isAdmin ? (
              <div className="empty"><b>Owner/Admin access required</b><p>This review queue is available only to MIZAKI moderators.</p></div>
            ) : pendingMedia.length === 0 ? (
              <div className="empty"><b>Queue is clear</b><p>There are no profile images waiting for review.</p></div>
            ) : pendingMedia.map((item) => (
              <article className="media-review-card" key={item.id}>
                <div className="media-review-preview">
                  {item.previewUrl ? <img src={item.previewUrl} alt={item.media_type + " awaiting moderation"} /> : <span>Preview unavailable</span>}
                </div>
                <div className="media-review-copy">
                  <b>{item.media_type === "avatar" ? "Avatar upload" : "Banner upload"}</b>
                  <small>{item.mime_type} · {(item.size_bytes / 1024 / 1024).toFixed(1)} MB</small>
                  <small>Member {item.user_id.slice(0, 8)} · {new Date(item.created_at).toLocaleString()}</small>
                </div>
                <div className="media-review-actions">
                  <button type="button" className="btn btn-danger btn-sm" disabled={mediaReviewBusy !== null} onClick={() => void decideMediaReview(item, "reject")}>{mediaReviewBusy === item.id ? "Saving…" : "Reject"}</button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={mediaReviewBusy !== null || !item.previewUrl} onClick={() => void decideMediaReview(item, "approve")}>Approve</button>
                </div>
              </article>
            ))}
          </div>
        );
      case "language":
        return (
          <div className="settings-content-stack">
            <SettingGroup>
              <div className="settings-language-option">
                <div><b>English</b><small>Use English across MIZAKI.</small></div>
                <button type="button" className={language === "en" ? "settings-language-check selected" : "settings-language-check"} onClick={() => { setLanguage("en"); save("mizaki-language", "en"); }} aria-pressed={language === "en"}>{language === "en" && <Check size={16} />}</button>
              </div>
              <div className="settings-language-option">
                <div><b>Filipino</b><small>Filipino interface translation is being prepared.</small></div>
                <button type="button" className={language === "fil" ? "settings-language-check selected" : "settings-language-check"} onClick={() => { setLanguage("fil"); save("mizaki-language", "fil"); }} aria-pressed={language === "fil"}>{language === "fil" && <Check size={16} />}</button>
              </div>
            </SettingGroup>
            {language === "fil" && <p className="settings-helper">Filipino is saved as your preference, but some interface text may remain in English until translation is complete.</p>}
            <p className="settings-helper">Current device time zone: {Intl.DateTimeFormat().resolvedOptions().timeZone || "Not available"}.</p>
          </div>
        );
      default:
        return null;
    }
  }

  return (
    <div className="settings-page settings-hub">
      <PageHeader title="Settings" />
      <div className={hasExplicitSection ? "settings-hub-layout has-selection" : "settings-hub-layout"}>
        <nav className="settings-nav" aria-label="Settings categories">
          {sections.filter((item) => item.id !== "moderation" || isAdmin).map((item) => {
            const Icon = item.icon;
            return (
              <button type="button" key={item.id} aria-current={selected === item.id ? "page" : undefined}
                className={selected === item.id ? "settings-nav-item active" : "settings-nav-item"}
                onClick={() => { setSearchParams({ section: item.id }); setNotice(""); }}>
                <span className="settings-nav-icon"><Icon size={18} /></span>
                <span className="settings-nav-title">{item.label}</span>
                {selected === item.id && <ChevronRight size={16} />}
              </button>
            );
          })}
        </nav>
        <main className="settings-panel">
          <button type="button" className="settings-mobile-back" onClick={() => setSearchParams({})}><ChevronLeft size={18} /> All settings</button>
          <div key={selected} className="settings-screen">
            <div className="settings-panel-heading">
              <div><h2>{selected === "moderation" && !isAdmin ? "Media review" : activeSection.label}</h2><p>{selected === "moderation" && !isAdmin ? "Moderator permissions are required" : activeSection.description}</p></div>
              <span className="settings-panel-mark">{(() => { const Icon = selected === "moderation" ? ShieldCheck : activeSection.icon; return <Icon size={21} />; })()}</span>
            </div>
            {renderContent()}
          </div>
        </main>
      </div>

      {emailSheet && (
        <Sheet title="Change email address" onClose={() => setEmailSheet(false)}>
          <form className="settings-security-form" onSubmit={(event) => void submitEmailChange(event)}>
            <div className="banner"><Lock size={18} /><p>First confirm your current password. MIZAKI then sends secure confirmation links to your current and new email addresses. Your email changes only after the required confirmations.</p></div>
            <label className="field-label" htmlFor="settings-email-current-password">Current password</label>
            <input id="settings-email-current-password" className="text-input" type="password" autoComplete="current-password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} required />
            <label className="field-label" htmlFor="settings-new-email">New email address</label>
            <input id="settings-new-email" className="text-input" type="email" autoComplete="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} required />
            {securityError && <div className="banner banner-error" role="alert">{securityError}</div>}
            <button className="btn btn-primary btn-block" disabled={securityBusy || !emailPassword || !newEmail}>{securityBusy ? "Requesting…" : "Send confirmation links"}</button>
          </form>
        </Sheet>
      )}

      {passwordSheet && (
        <Sheet title="Reset password" onClose={() => setPasswordSheet(false)}>
          <form className="settings-security-form" onSubmit={(event) => void submitPasswordChange(event)}>
            <div className="banner"><KeyRound size={18} /><p>Re-enter your current password before choosing a new one.</p></div>
            <label className="field-label" htmlFor="settings-password-current">Current password</label>
            <input id="settings-password-current" className="text-input" type="password" autoComplete="current-password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} required />
            <label className="field-label" htmlFor="settings-password-new">New password</label>
            <input id="settings-password-new" className="text-input" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
            <label className="field-label" htmlFor="settings-password-confirm">Confirm new password</label>
            <input id="settings-password-confirm" className="text-input" type="password" autoComplete="new-password" value={passwordConfirm} onChange={(event) => setPasswordConfirm(event.target.value)} required />
            {securityError && <div className="banner banner-error" role="alert">{securityError}</div>}
            <button className="btn btn-primary btn-block" disabled={securityBusy || !emailPassword || !newPassword || !passwordConfirm}>{securityBusy ? "Updating…" : "Update password"}</button>
          </form>
        </Sheet>
      )}

      {storageSheet && (
        <Sheet title="Reset MIZAKI preferences?" onClose={() => setStorageSheet(false)}>
          <div className="stack-sm">
            <p className="settings-helper">This resets only MIZAKI's local display and preference choices on this device. Your account, messages, profile and uploaded media are not deleted.</p>
            <button type="button" className="btn btn-danger btn-block" onClick={clearLocalPreferences}>Reset preferences</button>
            <button type="button" className="btn btn-plain btn-block" onClick={() => setStorageSheet(false)}>Keep my settings</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
