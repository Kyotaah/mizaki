import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

const DEMO_KEY = "mizaki-demo-session";

export type AppSession = {
  user: { id: string; email?: string };
  demo: boolean;
};

export function getDemoSession(): AppSession | null {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    return raw ? { user: JSON.parse(raw), demo: true } : null;
  } catch {
    return null;
  }
}

export async function signIn(email: string, password: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured. Use Preview mode or connect Supabase in the setup guide.");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signUp(
  email: string,
  password: string,
  username: string,
  displayName: string
): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    throw new Error("Username must be 3–20 characters and use only letters, numbers, or underscores.");
  }

  const { data: existing, error: lookupError } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (lookupError) throw lookupError;
  if (existing) throw new Error("That username is already taken. Try another one.");

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/verify`,
      data: { username, display_name: displayName || username },
    },
  });
  if (error) throw error;
}

export async function resendSignupConfirmation(email: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${window.location.origin}/auth/verify` },
  });
  if (error) throw error;
}

export function startDemo(email = "player@mizaki.local"): void {
  localStorage.setItem(DEMO_KEY, JSON.stringify({ id: "demo-player-001", email }));
}

export async function signOut(): Promise<void> {
  localStorage.removeItem(DEMO_KEY);
  if (supabase) await supabase.auth.signOut();
}

export function sessionFromSupabase(session: Session | null): AppSession | null {
  if (!session?.user) return null;
  return { user: { id: session.user.id, email: session.user.email }, demo: false };
}
