import type { Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { isRecord } from "../lib/validation.ts";
import { clearMochyActivity, syncMochyActivity } from "./presence.ts";

type Visibility = "everyone" | "friends" | "nobody";
type PresenceSettings = { enabled: boolean; visibility: Visibility };

async function readSharedPresenceSettings(userId: string, env: Env): Promise<{ enabled: boolean; visibility: Visibility }> {
  const response = await supabaseRequest(
    env,
    `activity_presence_settings?select=enabled,visibility&user_id=eq.${encodeURIComponent(userId)}&limit=1`
  );
  if (!response.ok) throw new Error("Could not verify MIZAKI Rich Presence settings.");
  const rows = await response.json() as { enabled?: boolean; visibility?: string }[];
  return {
    enabled: rows[0]?.enabled === true,
    visibility: visibilityValue(rows[0]?.visibility) ? rows[0].visibility : "friends",
  };
}


const PAIRING_LIFETIME_MS = 5 * 60 * 1000;
const PRESENCE_LIFETIME_MS = 90 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function nowIso(): string {
  return new Date().toISOString();
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomPairingCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => CODE_ALPHABET[byte & 31]).join("");
}

function randomBridgeToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function visibilityValue(value: unknown): value is Visibility {
  return value === "everyone" || value === "friends" || value === "nobody";
}

async function readSettings(userId: string, env: Env): Promise<PresenceSettings> {
  const response = await supabaseRequest(
    env,
    `mochy_presence_settings?select=enabled,visibility&user_id=eq.${encodeURIComponent(userId)}&limit=1`
  );
  if (!response.ok) throw new Error("Could not load Mochy sharing settings.");
  const rows = await response.json() as { enabled?: boolean; visibility?: string }[];
  const row = rows[0];
  return {
    enabled: row?.enabled === true,
    visibility: visibilityValue(row?.visibility) ? row.visibility : "friends",
  };
}

async function clearPresence(userId: string, env: Env): Promise<void> {
  await supabaseRequest(env, `mochy_presence?user_id=eq.${encodeURIComponent(userId)}`, "DELETE");
  await clearMochyActivity(userId, env);
}

async function saveSettings(
  userId: string,
  env: Env,
  settings: PresenceSettings
): Promise<boolean> {
  const response = await supabaseRequest(
    env,
    "mochy_presence_settings?on_conflict=user_id",
    "POST",
    { user_id: userId, enabled: settings.enabled, visibility: settings.visibility, updated_at: nowIso() },
    "resolution=merge-duplicates,return=minimal"
  );
  return response.ok;
}

async function getUserSettings(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env, newBudget());
  if (!memberId) return jsonError("Please sign in again.", 401);

  try {
    const [settings, deviceResponse, presenceResponse] = await Promise.all([
      readSettings(memberId, env),
      supabaseRequest(
        env,
        `mochy_bridge_devices?select=device_name,last_seen_at&user_id=eq.${encodeURIComponent(memberId)}&limit=1`
      ),
      supabaseRequest(
        env,
        `mochy_presence?select=track_title,artist,album,playback_state,source_app,source_package,updated_at,expires_at&user_id=eq.${encodeURIComponent(memberId)}&limit=1`
      ),
    ]);
    if (!deviceResponse.ok || !presenceResponse.ok) {
      return jsonError("Could not load the Mochy connection status.", 500);
    }
    const devices = await deviceResponse.json() as { device_name?: string; last_seen_at?: string }[];
    const presenceRows = await presenceResponse.json() as {
      track_title?: string; artist?: string; album?: string; playback_state?: string;
      source_app?: string; source_package?: string; updated_at?: string; expires_at?: string;
    }[];
    const latestPresence = presenceRows[0];
    return json({
      ...settings,
      connected: devices.length > 0,
      deviceName: devices[0]?.device_name ?? null,
      lastSeenAt: devices[0]?.last_seen_at ?? null,
      presence: latestPresence ? {
        trackTitle: latestPresence.track_title ?? "",
        sourceApp: latestPresence.source_app ?? "Mochy Music",
        sourcePackage: latestPresence.source_package ?? "mochy",
        artist: latestPresence.artist ?? "",
        album: latestPresence.album ?? "",
        playbackState: latestPresence.playback_state ?? "paused",
        updatedAt: latestPresence.updated_at ?? null,
        expiresAt: latestPresence.expires_at ?? null,
      } : null,
    });
  } catch {
    return jsonError("Could not load Mochy sharing settings.", 500);
  }
}

async function updateUserSettings(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env, newBudget());
  if (!memberId) return jsonError("Please sign in again.", 401);

  const body = await readJson(request);
  if (!isRecord(body) ||
      typeof body.enabled !== "boolean" ||
      !visibilityValue(body.visibility)) {
    return jsonError("Choose a sharing toggle and a valid visibility setting.", 400);
  }

  const settings: PresenceSettings = { enabled: body.enabled, visibility: body.visibility };
  if (settings.enabled) {
    const globalSettings = await readSharedPresenceSettings(memberId, env).catch(() => null);
    if (!globalSettings?.enabled) {
      return jsonError("Turn on MIZAKI Rich Presence sharing before enabling Mochy activity.", 409);
    }
  }
  if (!await saveSettings(memberId, env, settings)) {
    return jsonError("Could not save Mochy sharing settings.", 500);
  }
  if (!settings.enabled) await clearPresence(memberId, env);

  return json({ success: true, ...settings });
}

async function createPairingCode(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env, newBudget());
  if (!memberId) return jsonError("Please sign in again.", 401);

  // Create the default private setting before the companion can send any playback data.
  const settingResponse = await supabaseRequest(
    env,
    "mochy_presence_settings?on_conflict=user_id",
    "POST",
    { user_id: memberId, enabled: false, visibility: "friends", updated_at: nowIso() },
    "resolution=ignore-duplicates,return=minimal"
  );
  if (!settingResponse.ok) {
    console.error("[mochy] sharing settings preparation failed:", settingResponse.status, (await settingResponse.text()).slice(0, 180));
    return jsonError("Could not prepare Mochy sharing settings.", 500);
  }

  await supabaseRequest(
    env,
    `mochy_bridge_pairings?user_id=eq.${encodeURIComponent(memberId)}`,
    "DELETE"
  );

  const code = randomPairingCode();
  const expiresAt = new Date(Date.now() + PAIRING_LIFETIME_MS).toISOString();
  const codeHash = await sha256Hex(code);
  const insert = await supabaseRequest(
    env,
    "mochy_bridge_pairings",
    "POST",
    { user_id: memberId, code_hash: codeHash, expires_at: expiresAt },
    "return=minimal"
  );
  if (!insert.ok) {
    console.error("[mochy] pairing code insert failed:", insert.status, (await insert.text()).slice(0, 180));
    return jsonError("Could not create a pairing code. Please try again.", 500);
  }

  return json({ code, expiresAt });
}

async function exchangePairingCode(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!isRecord(body) || typeof body.code !== "string") {
    return jsonError("Enter the pairing code from MIZAKI Settings.", 400);
  }
  const code = body.code.toUpperCase().replace(/[^A-Z2-9]/g, "");
  if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) {
    return jsonError("That pairing code is invalid or expired.", 400);
  }

  const codeHash = await sha256Hex(code);
  const claimed = await supabaseRequest(
    env,
    `mochy_bridge_pairings?code_hash=eq.${codeHash}&consumed_at=is.null&expires_at=gt.${encodeURIComponent(nowIso())}`,
    "PATCH",
    { consumed_at: nowIso() },
    "return=representation"
  );
  if (!claimed.ok) return jsonError("Could not verify the pairing code. Try again.", 500);
  const pairings = await claimed.json() as { user_id?: string }[];
  const userId = pairings[0]?.user_id;
  if (!userId) return jsonError("That pairing code is invalid, expired, or already used.", 400);

  const token = randomBridgeToken();
  const tokenHash = await sha256Hex(token);
  const deviceName = typeof body.deviceName === "string"
    ? body.deviceName.trim().slice(0, 48) || "Android device"
    : "Android device";
  const saved = await supabaseRequest(
    env,
    "mochy_bridge_devices?on_conflict=user_id",
    "POST",
    { user_id: userId, token_hash: tokenHash, device_name: deviceName, last_seen_at: nowIso() },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!saved.ok) {
    console.error("[mochy] bridge device save failed:", saved.status, (await saved.text()).slice(0, 180));
    return jsonError("The code was accepted but the device could not be linked. Generate a new code.", 500);
  }

  return json({ success: true, bridgeToken: token });
}

async function authenticateBridge(request: Request, env: Env): Promise<string | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{40,80})$/);
  if (!match) return null;

  const tokenHash = await sha256Hex(match[1]);
  const response = await supabaseRequest(
    env,
    `mochy_bridge_devices?select=user_id&token_hash=eq.${tokenHash}&limit=1`
  );
  if (!response.ok) return null;
  const rows = await response.json() as { user_id?: string }[];
  const userId = rows[0]?.user_id;
  if (!userId) return null;

  await supabaseRequest(
    env,
    `mochy_bridge_devices?token_hash=eq.${tokenHash}`,
    "PATCH",
    { last_seen_at: nowIso() },
    "return=minimal"
  );
  return userId;
}

async function writePresence(request: Request, env: Env): Promise<Response> {
  const userId = await authenticateBridge(request, env);
  if (!userId) return jsonError("This MIZAKI bridge is no longer linked. Pair it again in Settings.", 401);

  const settings = await readSettings(userId, env).catch(() => null);
  if (!settings) return jsonError("Could not verify your MIZAKI sharing settings.", 500);
  if (!settings.enabled) {
    await clearPresence(userId, env);
    return json({ accepted: false, reason: "sharing_disabled" });
  }

  const body = await readJson(request);
  if (!isRecord(body) ||
      typeof body.title !== "string" ||
      typeof body.artist !== "string" ||
      typeof body.album !== "string" ||
      !["playing", "paused", "buffering", "idle"].includes(String(body.playbackState))) {
    return jsonError("The Mochy playback update is invalid.", 400);
  }

  const title = body.title.trim().slice(0, 180);
  const artist = body.artist.trim().slice(0, 180);
  const album = body.album.trim().slice(0, 180);
  const playbackState = body.playbackState as "playing" | "paused" | "buffering" | "idle";

  if (!title || playbackState === "idle") {
    await clearPresence(userId, env);
    return json({ accepted: true, cleared: true });
  }

  const durationMs = typeof body.durationMs === "number" && Number.isFinite(body.durationMs)
    ? Math.max(0, Math.min(86_400_000, Math.floor(body.durationMs)))
    : 0;
  const positionMs = typeof body.positionMs === "number" && Number.isFinite(body.positionMs)
    ? Math.max(0, Math.min(durationMs || 86_400_000, Math.floor(body.positionMs)))
    : 0;
  const rawArtworkUrl = typeof body.artworkUrl === "string" ? body.artworkUrl : "";
  const artworkUrl = rawArtworkUrl.length <= 2048 &&
    (() => { try { return new URL(rawArtworkUrl).protocol === "https:"; } catch { return false; } })()
    ? rawArtworkUrl
    : null;
  const now = Date.now();
  const updatedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + PRESENCE_LIFETIME_MS).toISOString();

  const saved = await supabaseRequest(
    env,
    "mochy_presence?on_conflict=user_id",
    "POST",
    {
      user_id: userId,
      track_title: title,
      artist,
      album,
      playback_state: playbackState,
      duration_ms: durationMs,
      position_ms: positionMs,
      artwork_url: artworkUrl,
      updated_at: updatedAt,
      expires_at: expiresAt,
    },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!saved.ok) {
    console.error("[mochy] presence update failed:", saved.status, (await saved.text()).slice(0, 180));
    return jsonError("Could not update your MIZAKI listening status.", 500);
  }

  // Keep the original Mochy profile card backwards compatible while also publishing
  // the same song into the shared Phase 2.5 activity stream when global sharing is on.
  await syncMochyActivity(userId, env, { title, artist, playbackState });

  return json({ accepted: true, expiresAt });
}


/** Native Android media-session updates use the signed-in account; no bridge pairing token is needed. */
async function writeNativePresence(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  const globalSettings = await readSharedPresenceSettings(userId, env).catch(() => null);
  if (!globalSettings) return jsonError("Could not verify MIZAKI Rich Presence settings.", 500);
  if (!globalSettings.enabled) {
    await clearPresence(userId, env);
    return json({ accepted: false, reason: "sharing_disabled" });
  }

  // The public-profile RLS policy uses this legacy settings row. Keep it aligned
  // with the single Rich Presence master switch and visibility audience.
  const syncedSettings = await supabaseRequest(
    env,
    "mochy_presence_settings?on_conflict=user_id",
    "POST",
    {
      user_id: userId,
      enabled: true,
      visibility: globalSettings.visibility,
      updated_at: nowIso(),
    },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!syncedSettings.ok) return jsonError("Could not synchronize music activity privacy settings.", 500);

  if (request.method === "DELETE") {
    await clearPresence(userId, env);
    return json({ success: true, cleared: true });
  }

  const body = await readJson(request);
  if (!isRecord(body) ||
      typeof body.sourceApp !== "string" ||
      typeof body.sourcePackage !== "string" ||
      typeof body.title !== "string" ||
      typeof body.artist !== "string" ||
      typeof body.album !== "string" ||
      !["playing", "paused", "buffering", "idle"].includes(String(body.playbackState))) {
    return jsonError("The Android media-session update is invalid.", 400);
  }

  const sourceApp = body.sourceApp.trim().slice(0, 100);
  const sourcePackage = body.sourcePackage.trim().slice(0, 128);
  const title = body.title.trim().slice(0, 180);
  const artist = body.artist.trim().slice(0, 180);
  const album = body.album.trim().slice(0, 180);
  const playbackState = body.playbackState as "playing" | "paused" | "buffering" | "idle";
  if (!sourceApp || !sourcePackage || !/^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$/.test(sourcePackage)) {
    return jsonError("The detected media app is invalid.", 400);
  }
  if (!title || !artist || playbackState === "idle") {
    await clearPresence(userId, env);
    return json({ accepted: true, cleared: true });
  }

  const durationMs = typeof body.durationMs === "number" && Number.isFinite(body.durationMs)
    ? Math.max(0, Math.min(86_400_000, Math.floor(body.durationMs)))
    : 0;
  const positionMs = typeof body.positionMs === "number" && Number.isFinite(body.positionMs)
    ? Math.max(0, Math.min(durationMs || 86_400_000, Math.floor(body.positionMs)))
    : 0;
  const rawArtworkUrl = typeof body.artworkUrl === "string" ? body.artworkUrl : "";
  const artworkUrl = rawArtworkUrl.length <= 2048 &&
    (() => { try { return new URL(rawArtworkUrl).protocol === "https:"; } catch { return false; } })()
    ? rawArtworkUrl
    : null;
  const now = Date.now();
  const updatedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + PRESENCE_LIFETIME_MS).toISOString();

  const saved = await supabaseRequest(
    env,
    "mochy_presence?on_conflict=user_id",
    "POST",
    {
      user_id: userId,
      source_app: sourceApp,
      source_package: sourcePackage,
      track_title: title,
      artist,
      album,
      playback_state: playbackState,
      duration_ms: durationMs,
      position_ms: positionMs,
      artwork_url: artworkUrl,
      updated_at: updatedAt,
      expires_at: expiresAt,
    },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!saved.ok) {
    console.error("[mochy] native media presence update failed:", saved.status, (await saved.text()).slice(0, 180));
    return jsonError("Could not update your MIZAKI listening status.", 500);
  }

  await syncMochyActivity(userId, env, { title, artist, playbackState, sourceApp });
  return json({ accepted: true, expiresAt });
}

async function disconnectBridge(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env, newBudget());
  if (!memberId) return jsonError("Please sign in again.", 401);

  await supabaseRequest(env, `mochy_bridge_devices?user_id=eq.${encodeURIComponent(memberId)}`, "DELETE");
  await supabaseRequest(env, `mochy_bridge_pairings?user_id=eq.${encodeURIComponent(memberId)}`, "DELETE");
  await clearPresence(memberId, env);
  const settings = await readSettings(memberId, env).catch(() => ({ enabled: false, visibility: "friends" as Visibility }));
  await saveSettings(memberId, env, { ...settings, enabled: false });
  return json({ success: true, connected: false, enabled: false });
}

export async function handleMochy(request: Request, env: Env, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/mochy/")) return null;

  if (url.pathname === "/api/mochy/settings") {
    if (request.method === "GET") return getUserSettings(request, env);
    if (request.method === "PUT") return updateUserSettings(request, env);
    return methodNotAllowed();
  }

  if (url.pathname === "/api/mochy/pairing") {
    if (request.method !== "POST") return methodNotAllowed();
    return createPairingCode(request, env);
  }

  if (url.pathname === "/api/mochy/exchange") {
    if (request.method !== "POST") return methodNotAllowed();
    return exchangePairingCode(request, env);
  }

  if (url.pathname === "/api/mochy/native") {
    if (request.method === "PUT" || request.method === "DELETE") return writeNativePresence(request, env);
    return methodNotAllowed();
  }

  if (url.pathname === "/api/mochy/presence") {
    if (request.method === "PUT") return writePresence(request, env);
    if (request.method === "DELETE") {
      const userId = await authenticateBridge(request, env);
      if (!userId) return jsonError("This MIZAKI bridge is no longer linked. Pair it again in Settings.", 401);
      await clearPresence(userId, env);
      return json({ success: true, cleared: true });
    }
    return methodNotAllowed();
  }

  if (url.pathname === "/api/mochy/connection") {
    if (request.method !== "DELETE") return methodNotAllowed();
    return disconnectBridge(request, env);
  }

  return null;
}
