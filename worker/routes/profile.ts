import type { Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { authenticate, requireAdmin, supabaseRequest } from "../lib/supabase.ts";
import { isRecord, validUsername } from "../lib/validation.ts";

/**
 * POST /api/profile/username
 * Verifies the current password against Supabase Auth before changing a username.
 * The browser never gets the service-role key and cannot bypass this route because
 * the database trigger also rejects direct client-side username updates.
 */
async function changeUsername(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);
  if (!memberId) return jsonError("Please sign in again.", 401);

  const body = await readJson(request);
  if (!isRecord(body) || !validUsername(body.username) ||
      typeof body.password !== "string" || body.password.length < 1 || body.password.length > 256) {
    return jsonError("Enter a valid username and your current password.", 400);
  }

  const username = body.username.toLowerCase();
  const authorization = request.headers.get("Authorization");
  if (!authorization) return jsonError("Please sign in again.", 401);

  const userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SECRET_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userResponse.ok) return jsonError("Your session could not be verified. Sign in again.", 401);

  const user = await userResponse.json() as { id?: string; email?: string };
  if (!user.id || user.id.toLowerCase() !== memberId.toLowerCase() || !user.email) {
    return jsonError("Your account could not be verified.", 401);
  }

  // Password grant verifies the credential without logging or returning it to the client.
  const passwordResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: user.email, password: body.password }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!passwordResponse.ok) {
    return jsonError("That password is incorrect. Your username was not changed.", 403);
  }

  const verified = await passwordResponse.json() as { user?: { id?: string } };
  if (verified.user?.id?.toLowerCase() !== memberId.toLowerCase()) {
    return jsonError("The password did not verify this account.", 403);
  }

  const update = await supabaseRequest(
    env,
    `profiles?id=eq.${encodeURIComponent(memberId)}`,
    "PATCH",
    { username },
    "return=representation",
    budget,
  );

  if (update.status === 409 || update.status === 23505) {
    return jsonError("That username is already taken.", 409);
  }
  if (!update.ok) {
    const details = await update.text();
    if (details.includes("23505") || details.toLowerCase().includes("duplicate key")) {
      return jsonError("That username is already taken.", 409);
    }
    console.error("[profile] username update failed:", update.status, details.slice(0, 240));
    return jsonError("Could not update your username. Please try again.", 500);
  }

  const rows = await update.json() as { username?: string }[];
  return json({ success: true, username: rows[0]?.username ?? username });
}


type MediaType = "avatar" | "banner";
type PendingMedia = {
  id: string;
  user_id: string;
  media_type: MediaType;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

const MEDIA_TYPES: Record<string, { extension: string }> = {
  "image/jpeg": { extension: "jpg" },
  "image/png": { extension: "png" },
  "image/webp": { extension: "webp" },
  "image/gif": { extension: "gif" },
};

function validImageSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mime === "image/gif") {
    const header = new TextDecoder().decode(bytes.slice(0, 6));
    return header === "GIF87a" || header === "GIF89a";
  }
  if (mime === "image/webp") {
    const riff = new TextDecoder().decode(bytes.slice(0, 4));
    const webp = new TextDecoder().decode(bytes.slice(8, 12));
    return riff === "RIFF" && webp === "WEBP";
  }
  return false;
}

function storageHeaders(env: Env, contentType?: string): HeadersInit {
  return {
    apikey: env.SUPABASE_SECRET_KEY,
    Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
    ...(contentType ? { "Content-Type": contentType } : {}),
  };
}

/** Public profile media uploads use the member JWT so Storage's own-user path policy still applies. */
function memberStorageHeaders(request: Request, env: Env, contentType?: string): HeadersInit {
  return {
    apikey: env.SUPABASE_SECRET_KEY,
    Authorization: request.headers.get("Authorization") ?? "",
    ...(contentType ? { "Content-Type": contentType } : {}),
  };
}

async function uploadProfileMedia(request: Request, env: Env): Promise<Response> {
  const budget = newBudget();
  const memberId = await authenticate(request, env, budget);
  if (!memberId) return jsonError("Please sign in first.", 401);

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 10 * 1024 * 1024 + 512 * 1024) return jsonError("That upload is too large.", 413);

  const form = await request.formData();
  const rawFile = form.get("file");
  const mediaType = form.get("mediaType");
  if (!(rawFile instanceof File) || (mediaType !== "avatar" && mediaType !== "banner")) {
    return jsonError("Choose an avatar or banner image.", 400);
  }

  const rules = MEDIA_TYPES[rawFile.type];
  const maxBytes = mediaType === "avatar" ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
  if (!rules || rawFile.size <= 0 || rawFile.size > maxBytes) {
    return jsonError("Use a JPG, PNG, WebP or GIF image within the size limit.", 400);
  }

  const bytes = new Uint8Array(await rawFile.arrayBuffer());
  if (!validImageSignature(bytes, rawFile.type)) {
    return jsonError("That file does not match its image format.", 400);
  }

  const path = `${memberId}/${mediaType}-${Date.now()}-${crypto.randomUUID()}.${rules.extension}`;
  const upload = await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media/${path}`, {
    method: "POST",
    headers: { ...memberStorageHeaders(request, env, rawFile.type), "x-upsert": "false" },
    body: bytes,
    signal: AbortSignal.timeout(15_000),
  });
  if (!upload.ok) {
    console.error("[profile-media] publish upload failed:", upload.status, (await upload.text()).slice(0, 220));
    return jsonError("Could not upload this image. Please try again.", 502);
  }

  const publicUrl = `${env.SUPABASE_URL}/storage/v1/object/public/profile-media/${path}`;
  const field = mediaType === "avatar" ? "avatar_url" : "banner_url";
  const profileUpdate = await supabaseRequest(
    env,
    `profiles?id=eq.${encodeURIComponent(memberId)}`,
    "PATCH",
    { [field]: publicUrl },
    "return=minimal",
    budget,
  );

  if (!profileUpdate.ok) {
    const details = await profileUpdate.text();
    await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media/${path}`, {
      method: "DELETE",
      headers: memberStorageHeaders(request, env),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
    console.error("[profile-media] profile update failed:", profileUpdate.status, details.slice(0, 220));
    return jsonError("The image uploaded but could not be attached to your profile. Please try again.", 500);
  }

  return json({ success: true, status: "published", mediaType, url: publicUrl });
}

async function listPendingMedia(request: Request, env: Env): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (!admin.ok) return jsonError(admin.error, admin.status);

  const response = await supabaseRequest(env,
    "profile_media_reviews?select=id,user_id,media_type,storage_path,mime_type,size_bytes,status,created_at&status=eq.pending&order=created_at.asc&limit=40");
  if (!response.ok) return jsonError("Could not load pending profile media.", 500);
  const rows = await response.json() as PendingMedia[];

  const items = await Promise.all(rows.map(async (row) => {
    const signed = await fetch(`${env.SUPABASE_URL}/storage/v1/object/sign/profile-media-review/${row.storage_path}`, {
      method: "POST",
      headers: storageHeaders(env, "application/json"),
      body: JSON.stringify({ expiresIn: 1800 }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!signed.ok) return { ...row, previewUrl: null as string | null };
    const payload = await signed.json() as { signedURL?: string };
    const url = payload.signedURL
      ? (payload.signedURL.startsWith("http") ? payload.signedURL : `${env.SUPABASE_URL}/storage/v1${payload.signedURL}`)
      : null;
    return { ...row, previewUrl: url };
  }));

  return json({ items });
}

async function reviewPendingMedia(request: Request, env: Env, reviewId: string): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (!admin.ok) return jsonError(admin.error, admin.status);
  if (!/^[0-9a-f-]{36}$/i.test(reviewId)) return jsonError("Invalid media review id.", 400);

  const body = await readJson(request);
  if (!isRecord(body) || (body.decision !== "approve" && body.decision !== "reject")) {
    return jsonError("Choose approve or reject.", 400);
  }

  const rowResponse = await supabaseRequest(env,
    `profile_media_reviews?select=id,user_id,media_type,storage_path,mime_type,size_bytes,status,created_at&id=eq.${encodeURIComponent(reviewId)}&limit=1`);
  if (!rowResponse.ok) return jsonError("Could not load this review.", 500);
  const rows = await rowResponse.json() as PendingMedia[];
  const row = rows[0];
  if (!row || row.status !== "pending") return jsonError("This media item is no longer awaiting review.", 409);

  if (body.decision === "approve") {
    const staged = await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media-review/${row.storage_path}`, {
      headers: storageHeaders(env),
      signal: AbortSignal.timeout(15_000),
    });
    if (!staged.ok) return jsonError("The private review image could not be opened.", 502);

    const published = await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media/${row.storage_path}`, {
      method: "POST",
      headers: { ...storageHeaders(env, row.mime_type), "x-upsert": "true" },
      body: await staged.arrayBuffer(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!published.ok) {
      console.error("[profile-media] publish failed:", published.status, (await published.text()).slice(0, 220));
      return jsonError("Could not publish the approved image.", 502);
    }

    const publicUrl = `${env.SUPABASE_URL}/storage/v1/object/public/profile-media/${row.storage_path}`;
    const field = row.media_type === "avatar" ? "avatar_url" : "banner_url";
    const profileUpdate = await supabaseRequest(env,
      `profiles?id=eq.${encodeURIComponent(row.user_id)}`, "PATCH", { [field]: publicUrl }, "return=minimal");
    if (!profileUpdate.ok) {
      await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media/${row.storage_path}`, {
        method: "DELETE", headers: storageHeaders(env), signal: AbortSignal.timeout(10_000),
      }).catch(() => undefined);
      return jsonError("The image was approved but could not be attached to the profile.", 500);
    }
  }

  const status = body.decision === "approve" ? "approved" : "rejected";
  const update = await supabaseRequest(env,
    `profile_media_reviews?id=eq.${encodeURIComponent(reviewId)}&status=eq.pending`,
    "PATCH",
    { status, reviewed_by: admin.memberId, reviewed_at: new Date().toISOString() },
    "return=minimal");
  if (!update.ok) return jsonError("Could not save the moderation decision.", 500);

  await fetch(`${env.SUPABASE_URL}/storage/v1/object/profile-media-review/${row.storage_path}`, {
    method: "DELETE", headers: storageHeaders(env), signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);

  return json({ success: true, status });
}

async function handleMediaReview(request: Request, env: Env, url: URL): Promise<Response | null> {
  if (url.pathname === "/api/profile/media") {
    if (request.method !== "POST") return methodNotAllowed();
    return uploadProfileMedia(request, env);
  }
  if (url.pathname === "/api/admin/profile-media-reviews") {
    if (request.method !== "GET") return methodNotAllowed();
    return listPendingMedia(request, env);
  }
  const match = url.pathname.match(/^\/api\/admin\/profile-media-reviews\/([0-9a-f-]{36})\/decision$/i);
  if (match) {
    if (request.method !== "POST") return methodNotAllowed();
    return reviewPendingMedia(request, env, match[1]);
  }
  return null;
}

export async function handleProfile(request: Request, env: Env, url: URL): Promise<Response | null> {
  const mediaResponse = await handleMediaReview(request, env, url);
  if (mediaResponse) return mediaResponse;
  if (url.pathname !== "/api/profile/username") return null;
  if (request.method !== "POST") return methodNotAllowed();
  return changeUsername(request, env);
}
