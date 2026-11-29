
import { supabase } from "./supabase";

export type MizakiProfile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
};

export async function loadProfile(
  userId: string,
  email?: string
): Promise<MizakiProfile> {
  if (!supabase) {
    return {
      id: userId,
      username: (email?.split("@")[0] || "player")
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, ""),
      display_name: email?.split("@")[0] || "MIZAKI Player",
      bio: "Building my gaming identity on MIZAKI.",
      avatar_url: null,
      banner_url: null,
    };
  }

  const fields =
    "id, username, display_name, bio, avatar_url, banner_url";

  const { data, error } = await supabase
    .from("profiles")
    .select(fields)
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (data) return data as MizakiProfile;

  const base = (email?.split("@")[0] || "player")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 18) || "player";

  const initial = {
    id: userId,
    username: `${base}_${userId.slice(0, 5)}`,
    display_name: email?.split("@")[0] || "MIZAKI Player",
    bio: "Building my gaming identity on MIZAKI.",
    avatar_url: null,
    banner_url: null,
  };

  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert(initial)
    .select(fields)
    .single();

  if (insertError) throw insertError;
  return created as MizakiProfile;
}

export async function saveProfile(
  profile: MizakiProfile
): Promise<MizakiProfile> {
  if (!supabase) return profile;

  const { data, error } = await supabase
    .from("profiles")
    .upsert(profile)
    .select(
      "id, username, display_name, bio, avatar_url, banner_url"
    )
    .single();

  if (error) throw error;
  return data as MizakiProfile;
}

export async function uploadProfileMedia(
  userId: string,
  file: File,
  type: "avatar" | "banner"
): Promise<string> {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Use JPG, PNG, WebP, or GIF images.");
  }

  const limit = type === "avatar" ? 5 : 10;

  if (file.size > limit * 1024 * 1024) {
    throw new Error(`Maximum ${limit} MB for ${type} images.`);
  }

  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };

  const extension = extensions[file.type];

  const path =
    `${userId}/${type}-${Date.now()}-${crypto.randomUUID()}.${extension}`;

  const { error } = await supabase.storage
    .from("profile-media")
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });

  if (error) throw error;

  const { data } = supabase.storage
    .from("profile-media")
    .getPublicUrl(path);

  return data.publicUrl;
}
