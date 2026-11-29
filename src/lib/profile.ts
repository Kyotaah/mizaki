import { supabase } from "./supabase";

export type MizakiProfile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
};

export async function loadProfile(userId: string, email?: string): Promise<MizakiProfile> {
  if (!supabase) {
    return {
      id: userId,
      username: (email?.split("@")[0] || "player").toLowerCase().replace(/[^a-z0-9_]/g, ""),
      display_name: email?.split("@")[0] || "MIZAKI Player",
      bio: "Building my gaming identity on MIZAKI.",
      avatar_url: null,
    };
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, display_name, bio, avatar_url")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (data) return data as MizakiProfile;

  const base = (email?.split("@")[0] || "player").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 18) || "player";
  const initial = {
    id: userId,
    username: `${base}_${userId.slice(0, 5)}`,
    display_name: email?.split("@")[0] || "MIZAKI Player",
    bio: "Building my gaming identity on MIZAKI.",
    avatar_url: null,
  };
  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert(initial)
    .select("id, username, display_name, bio, avatar_url")
    .single();

  if (insertError) throw insertError;
  return created as MizakiProfile;
}

export async function saveProfile(profile: MizakiProfile): Promise<MizakiProfile> {
  if (!supabase) return profile;
  const { data, error } = await supabase
    .from("profiles")
    .upsert(profile)
    .select("id, username, display_name, bio, avatar_url")
    .single();
  if (error) throw error;
  return data as MizakiProfile;
}