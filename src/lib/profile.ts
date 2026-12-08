import type { CSSProperties } from "react";
import { supabase } from "./supabase";

export type ProfileAppearance = {
  background: string;
  gradient: string;
  accent: string;
  colorsEnabled: boolean;
  effect: "none" | "aurora" | "sparkle" | "grid";
  layout: "classic" | "wide" | "compact";
  radius: number;
};

export const DEFAULT_PROFILE_APPEARANCE: ProfileAppearance = {
  background: "#172033",
  gradient: "#35234c",
  accent: "#b8a2ff",
  colorsEnabled: false,
  effect: "aurora",
  layout: "classic",
  radius: 24,
};

function safeColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

export function normalizeProfileAppearance(value: unknown): ProfileAppearance {
  const raw = value && typeof value === "object" ? value as Partial<ProfileAppearance> : {};
  return {
    background: safeColor(raw.background, DEFAULT_PROFILE_APPEARANCE.background),
    gradient: safeColor(raw.gradient, DEFAULT_PROFILE_APPEARANCE.gradient),
    accent: safeColor(raw.accent, DEFAULT_PROFILE_APPEARANCE.accent),
    colorsEnabled: raw.colorsEnabled === true,
    effect: raw.effect === "aurora" || raw.effect === "sparkle" || raw.effect === "grid" ? raw.effect : "none",
    layout: raw.layout === "wide" || raw.layout === "compact" ? raw.layout : "classic",
    radius: typeof raw.radius === "number" && Number.isFinite(raw.radius)
      ? Math.min(36, Math.max(12, Math.round(raw.radius)))
      : DEFAULT_PROFILE_APPEARANCE.radius,
  };
}

function profileTextColors(background: string, gradient: string): { primary: string; muted: string } {
  const luminance = (hex: string) => {
    const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "172033";
    const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const backgrounds = [luminance(background), luminance(gradient)];
  const contrast = (foreground: number, backdrop: number) =>
    (Math.max(foreground, backdrop) + 0.05) / (Math.min(foreground, backdrop) + 0.05);
  const minimumContrast = (foreground: number) =>
    Math.min(...backgrounds.map((backdrop) => contrast(foreground, backdrop)));
  return minimumContrast(0) >= minimumContrast(1)
    ? { primary: "#171923", muted: "#343746" }
    : { primary: "#f8f9ff", muted: "#e3e5f0" };
}

export function profileAppearanceStyle(value: unknown): CSSProperties {
  const appearance = normalizeProfileAppearance(value);
  const text = appearance.colorsEnabled
    ? profileTextColors(appearance.background, appearance.gradient)
    : { primary: "var(--label)", muted: "var(--soft)" };
  return {
    "--profile-background": appearance.colorsEnabled ? appearance.background : "var(--panel)",
    "--profile-gradient": appearance.colorsEnabled ? appearance.gradient : "var(--panel2)",
    "--profile-accent": appearance.colorsEnabled ? appearance.accent : "var(--accent)",
    "--profile-text": text.primary,
    "--profile-muted-text": text.muted,
    "--profile-radius": `${appearance.radius}px`,
  } as CSSProperties;
}

export type MizakiProfile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  profile_appearance: ProfileAppearance;
};

const PROFILE_FIELDS = "id, username, display_name, bio, avatar_url, banner_url, profile_appearance";

function demoProfile(userId: string, email?: string): MizakiProfile {
  const base = (email?.split("@")[0] || "player").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "player";
  return {
    id: userId,
    username: base.length >= 3 ? base : `player_${userId.slice(0, 5)}`,
    display_name: email?.split("@")[0] || "MIZAKI Player",
    bio: "Building my gaming identity on MIZAKI.",
    avatar_url: null,
    banner_url: null,
    profile_appearance: DEFAULT_PROFILE_APPEARANCE,
  };
}

export async function loadProfile(userId: string, email?: string): Promise<MizakiProfile> {
  if (!supabase) return demoProfile(userId, email);

  const { data, error } = await supabase.from("profiles").select(PROFILE_FIELDS).eq("id", userId).maybeSingle();
  if (error) throw error;
  if (data) {
    return {
      ...(data as Omit<MizakiProfile, "profile_appearance">),
      profile_appearance: normalizeProfileAppearance((data as { profile_appearance?: unknown }).profile_appearance),
    };
  }

  const base = (email?.split("@")[0] || "player").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18) || "player";
  const initial = { ...demoProfile(userId, email), username: `${base}_${userId.slice(0, 5)}`.slice(0, 20) };
  const { data: created, error: insertError } = await supabase.from("profiles").insert(initial).select(PROFILE_FIELDS).single();
  if (insertError) throw insertError;
  return {
    ...(created as Omit<MizakiProfile, "profile_appearance">),
    profile_appearance: normalizeProfileAppearance((created as { profile_appearance?: unknown }).profile_appearance),
  };
}

export async function saveProfile(profile: MizakiProfile): Promise<MizakiProfile> {
  if (!supabase) return profile;
  const payload = { ...profile, profile_appearance: normalizeProfileAppearance(profile.profile_appearance) };
  const { data, error } = await supabase.from("profiles").upsert(payload).select(PROFILE_FIELDS).single();
  if (error) throw error;
  return {
    ...(data as Omit<MizakiProfile, "profile_appearance">),
    profile_appearance: normalizeProfileAppearance((data as { profile_appearance?: unknown }).profile_appearance),
  };
}

/** The Worker verifies the current password and the database rejects client-side bypasses. */
export async function changeUsernameWithPassword(username: string, password: string): Promise<string> {
  if (!supabase) throw new Error("Username changes are unavailable in Preview mode.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Sign in again.");
  const response = await fetch("/api/profile/username", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const result = await response.json().catch(() => ({})) as { username?: string; error?: string };
  if (!response.ok) throw new Error(result.error || "Could not verify your password.");
  return result.username || username;
}

export async function uploadProfileMedia(_userId: string, file: File, type: "avatar" | "banner"): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowedTypes.includes(file.type)) throw new Error("Use JPG, PNG, WebP, or GIF images.");
  const limit = type === "avatar" ? 5 : 10;
  if (file.size <= 0 || file.size > limit * 1024 * 1024) {
    throw new Error(`Maximum ${limit} MB for ${type} images.`);
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Sign in again.");

  const form = new FormData();
  form.set("file", file);
  form.set("mediaType", type);
  const response = await fetch("/api/profile/media", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const result = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(result.error || "Could not submit this image for moderation.");
}
