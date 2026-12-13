import type { Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { isRecord } from "../lib/validation.ts";

type Visibility = "everyone" | "friends" | "nobody";
type PresenceSettings = { enabled: boolean; visibility: Visibility };
type ActivityType = "game" | "app" | "music" | "custom";
type ActivitySource = "manual" | "android-usage" | "mochy" | "game-sdk";

const PRESENCE_LIFETIME_MS = 90 * 1000;
const PAIRING_LIFETIME_MS = 5 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SOURCE_KEYS = new Set<ActivitySource>(["manual", "android-usage", "mochy", "game-sdk"]);
const ACTIVITY_TYPES = new Set<ActivityType>(["game", "app", "music", "custom"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nowIso(): string {
  return new Date().toISOString();
}

function isVisibility(value: unknown): value is Visibility {
  return value === "everyone" || value === "friends" || value === "nobody";
}

function isSourceKey(value: unknown): value is ActivitySource {
  return typeof value === "string" && SOURCE_KEYS.has(value as ActivitySource);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomPairingCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => CODE_ALPHABET[byte & 31]).join("");
}

function randomDeviceToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function isOptionalTableMissing(response: Response): Promise<boolean> {
  if (response.status === 404) return true;
  if (response.status !== 400) return false;
  const body = await response.clone().json().catch(() => null) as { code?: string } | null;
  return body?.code === "PGRST205" || body?.code === "42P01";
}

async function readSettings(userId: string, env: Env): Promise<PresenceSettings> {
  const response = await supabaseRequest(
    env,
    `activity_presence_settings?select=enabled,visibility&user_id=eq.${encodeURIComponent(userId)}&limit=1`
  );
  if (!response.ok) throw new Error("Could not load activity sharing settings.");
  const rows = await response.json() as { enabled?: boolean; visibility?: string }[];
  const row = rows[0];
  return {
    enabled: row?.enabled === true,
    visibility: isVisibility(row?.visibility) ? row.visibility : "friends",
  };
}

async function saveSettings(userId: string, env: Env, settings: PresenceSettings): Promise<boolean> {
  const response = await supabaseRequest(
    env,
    "activity_presence_settings?on_conflict=user_id",
    "POST",
    { user_id: userId, enabled: settings.enabled, visibility: settings.visibility, updated_at: nowIso() },
    "resolution=merge-duplicates,return=minimal"
  );
  return response.ok;
}

async function clearActivities(userId: string, env: Env): Promise<boolean> {
  const response = await supabaseRequest(
    env,
    `activity_presence?user_id=eq.${encodeURIComponent(userId)}`,
    "DELETE"
  );
  return response.ok;
}

async function clearSourceActivity(userId: string, sourceKey: ActivitySource, activityKey: string, env: Env): Promise<boolean> {
  const response = await supabaseRequest(
    env,
    `activity_presence?user_id=eq.${encodeURIComponent(userId)}&source_key=eq.${encodeURIComponent(sourceKey)}&activity_key=eq.${encodeURIComponent(activityKey)}`,
    "DELETE"
  );
  return response.ok;
}

export async function clearMochyActivity(userId: string, env: Env): Promise<void> {
  if (!await clearSourceActivity(userId, "mochy", "listening", env)) {
    console.error("[presence] could not clear Mochy from shared activity.");
  }
}

/** Existing Mochy companion writes also feed the shared activity model, when the master switch is on. */
export async function syncMochyActivity(
  userId: string,
  env: Env,
  track: { title: string; artist: string; playbackState: string; sourceApp?: string } | null,
): Promise<void> {
  const settings = await readSettings(userId, env).catch(() => null);
  if (!settings?.enabled || !track || !track.title.trim() || track.playbackState === "idle") {
    await clearMochyActivity(userId, env);
    return;
  }

  const now = nowIso();
  const response = await supabaseRequest(
    env,
    "activity_presence?on_conflict=user_id,source_key,activity_key",
    "POST",
    {
      user_id: userId,
      source_key: "mochy",
      activity_key: "listening",
      activity_type: "music",
      app_id: "android-media",
      app_name: track.sourceApp?.trim().slice(0, 100) || "Mochy Music",
      details: track.title.trim().slice(0, 180),
      state: track.artist.trim().slice(0, 120),
      started_at: now,
      updated_at: now,
      expires_at: new Date(Date.now() + PRESENCE_LIFETIME_MS).toISOString(),
    },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!response.ok) console.error("[presence] Mochy shared activity update failed:", response.status);
}

export async function cleanupExpiredPresence(env: Env): Promise<void> {
  const response = await supabaseRequest(
    env,
    `activity_presence?expires_at=lt.${encodeURIComponent(nowIso())}`,
    "DELETE"
  );
  if (!response.ok) throw new Error("Could not remove expired activity presence rows.");
}

async function getSettings(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  try {
    const [settings, devicesResponse] = await Promise.all([
      readSettings(userId, env),
      supabaseRequest(
        env,
        `activity_source_devices?select=id,source_key,device_name,last_seen_at&user_id=eq.${encodeURIComponent(userId)}&order=last_seen_at.desc&limit=20`
      ),
    ]);
    if (!devicesResponse.ok) return jsonError("Could not load linked activity integrations.", 500);
    const devices = await devicesResponse.json() as {
      id: string; source_key: string; device_name: string; last_seen_at: string;
    }[];
    return json({
      ...settings,
      devices: devices.map((device) => ({
        id: device.id,
        sourceKey: device.source_key,
        deviceName: device.device_name,
        lastSeenAt: device.last_seen_at,
      })),
    });
  } catch {
    return jsonError("Could not load activity sharing settings.", 500);
  }
}

async function updateSettings(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  const body = await readJson(request);
  if (!isRecord(body) || typeof body.enabled !== "boolean" || !isVisibility(body.visibility)) {
    return jsonError("Choose an activity-sharing toggle and a valid visibility setting.", 400);
  }

  const settings: PresenceSettings = { enabled: body.enabled, visibility: body.visibility };
  const previous = await readSettings(userId, env).catch(() => null);
  if (!previous) return jsonError("Could not verify your current activity-sharing settings.", 500);

  // Clear old rows before re-enabling, so a failed earlier delete cannot resurrect old activity.
  if (settings.enabled && !previous.enabled && !await clearActivities(userId, env)) {
    return jsonError("Could not clear older activity before enabling sharing. Please try again.", 500);
  }

  // Synchronize the optional legacy Mochy visibility before saving the shared setting.
  // This ordering avoids leaving the richer music card visible to a broader audience
  // if the legacy settings update fails during a privacy change.
  const mochySettings = await supabaseRequest(
    env,
    `mochy_presence_settings?user_id=eq.${encodeURIComponent(userId)}`,
    "PATCH",
    settings.enabled
      ? { visibility: settings.visibility, updated_at: nowIso() }
      : { enabled: false, visibility: settings.visibility, updated_at: nowIso() },
    "return=minimal"
  );
  if (!mochySettings.ok && !await isOptionalTableMissing(mochySettings)) {
    return jsonError("Could not synchronize the legacy music sharing privacy setting. No global change was applied.", 500);
  }

  if (!await saveSettings(userId, env, settings)) {
    return jsonError("Could not save activity sharing settings.", 500);
  }

  if (!settings.enabled) {
    const [activitiesCleared, mochyCleared] = await Promise.all([
      clearActivities(userId, env),
      supabaseRequest(env, `mochy_presence?user_id=eq.${encodeURIComponent(userId)}`, "DELETE"),
    ]);
    if (!activitiesCleared || (!mochyCleared.ok && !await isOptionalTableMissing(mochyCleared))) {
      return jsonError("Sharing is off, but older activity could not be completely cleared yet. Please retry.", 500);
    }
  }
  return json({ success: true, ...settings });
}

async function createPairingCode(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  const body = await readJson(request);
  if (!isRecord(body) || body.sourceKey !== "game-sdk") {
    return jsonError("Choose a supported integration source.", 400);
  }

  const code = randomPairingCode();
  const codeHash = await sha256Hex(code);
  const expiresAt = new Date(Date.now() + PAIRING_LIFETIME_MS).toISOString();
  const deleted = await supabaseRequest(
    env,
    `activity_source_pairings?user_id=eq.${encodeURIComponent(userId)}&consumed_at=is.null`,
    "DELETE"
  );
  if (!deleted.ok) return jsonError("Could not rotate the previous pairing code.", 500);

  const saved = await supabaseRequest(
    env,
    "activity_source_pairings",
    "POST",
    { user_id: userId, source_key: "game-sdk", code_hash: codeHash, expires_at: expiresAt },
    "return=minimal"
  );
  if (!saved.ok) return jsonError("Could not create an integration pairing code.", 500);
  return json({ code, expiresAt, sourceKey: "game-sdk" });
}

async function exchangePairingCode(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!isRecord(body) || typeof body.code !== "string") {
    return jsonError("Enter the one-time pairing code from MIZAKI Settings.", 400);
  }
  const code = body.code.toUpperCase().replace(/[^A-Z2-9]/g, "");
  if (!/^[A-HJ-NP-Z2-9]{12}$/.test(code)) return jsonError("That pairing code is invalid or expired.", 400);

  const codeHash = await sha256Hex(code);
  const claimed = await supabaseRequest(
    env,
    `activity_source_pairings?code_hash=eq.${codeHash}&consumed_at=is.null&expires_at=gt.${encodeURIComponent(nowIso())}`,
    "PATCH",
    { consumed_at: nowIso() },
    "return=representation"
  );
  if (!claimed.ok) return jsonError("Could not verify the pairing code.", 500);
  const pairings = await claimed.json() as { user_id?: string; source_key?: string }[];
  const pairing = pairings[0];
  if (!pairing?.user_id || pairing.source_key !== "game-sdk") {
    return jsonError("That pairing code is invalid, expired, or already used.", 400);
  }

  const token = randomDeviceToken();
  const tokenHash = await sha256Hex(token);
  const deviceName = typeof body.deviceName === "string"
    ? body.deviceName.trim().slice(0, 64) || "Game integration"
    : "Game integration";
  const saved = await supabaseRequest(
    env,
    "activity_source_devices",
    "POST",
    {
      user_id: pairing.user_id,
      source_key: pairing.source_key,
      token_hash: tokenHash,
      device_name: deviceName,
      last_seen_at: nowIso(),
    },
    "return=minimal"
  );
  if (!saved.ok) return jsonError("The code was accepted, but the integration could not be linked. Generate a new code.", 500);
  return json({ success: true, accessToken: token, sourceKey: pairing.source_key });
}

type DeviceAuth = { userId: string; sourceKey: "game-sdk" };

async function authenticateSourceDevice(request: Request, env: Env): Promise<DeviceAuth | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{40,80})$/);
  if (!match) return null;
  const tokenHash = await sha256Hex(match[1]);
  const response = await supabaseRequest(
    env,
    `activity_source_devices?select=user_id,source_key,token_hash&token_hash=eq.${tokenHash}&limit=1`
  );
  if (!response.ok) return null;
  const rows = await response.json() as { user_id?: string; source_key?: string }[];
  const row = rows[0];
  if (!row?.user_id || row.source_key !== "game-sdk") return null;

  await supabaseRequest(
    env,
    `activity_source_devices?token_hash=eq.${tokenHash}`,
    "PATCH",
    { last_seen_at: nowIso() },
    "return=minimal"
  );
  return { userId: row.user_id, sourceKey: "game-sdk" };
}

async function resolveWriter(request: Request, env: Env): Promise<{ userId: string; sourceKey: ActivitySource | null } | null> {
  const userId = await authenticate(request, env, newBudget());
  if (userId) return { userId, sourceKey: null };
  const device = await authenticateSourceDevice(request, env);
  return device ? { userId: device.userId, sourceKey: device.sourceKey } : null;
}

async function writeActivity(request: Request, env: Env): Promise<Response> {
  const writer = await resolveWriter(request, env);
  if (!writer) return jsonError("Please sign in or reconnect the paired integration.", 401);

  const settings = await readSettings(writer.userId, env).catch(() => null);
  if (!settings) return jsonError("Could not verify your activity-sharing settings.", 500);
  if (!settings.enabled) return json({ accepted: false, reason: "sharing_disabled" });

  const body = await readJson(request);
  if (!isRecord(body) ||
      !isSourceKey(body.sourceKey) ||
      (writer.sourceKey === "game-sdk" ? body.sourceKey !== "game-sdk" :
        (body.sourceKey !== "manual" && body.sourceKey !== "android-usage")) ||
      typeof body.activityKey !== "string" ||
      !/^[A-Za-z0-9._:-]{1,64}$/.test(body.activityKey) ||
      typeof body.activityType !== "string" ||
      !ACTIVITY_TYPES.has(body.activityType as ActivityType)) {
    return jsonError("The activity update is invalid.", 400);
  }

  const appName = cleanText(body.appName, 100);
  if (!appName) return jsonError("Add an app or game name to the activity.", 400);

  const appId = cleanText(body.appId, 128);
  const details = cleanText(body.details, 180);
  const state = cleanText(body.state, 120);
  const now = Date.now();
  const requestedStart = typeof body.startedAt === "string" ? Date.parse(body.startedAt) : Number.NaN;
  const startedAt = Number.isFinite(requestedStart) && requestedStart <= now
    ? new Date(requestedStart).toISOString()
    : new Date(now).toISOString();
  const updatedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + PRESENCE_LIFETIME_MS).toISOString();

  const saved = await supabaseRequest(
    env,
    "activity_presence?on_conflict=user_id,source_key,activity_key",
    "POST",
    {
      user_id: writer.userId,
      source_key: body.sourceKey,
      activity_key: body.activityKey,
      activity_type: body.activityType,
      app_id: appId,
      app_name: appName,
      details,
      state,
      started_at: startedAt,
      updated_at: updatedAt,
      expires_at: expiresAt,
    },
    "resolution=merge-duplicates,return=minimal"
  );
  if (!saved.ok) {
    console.error("[presence] activity update failed:", saved.status, (await saved.text()).slice(0, 180));
    return jsonError("Could not publish your activity.", 500);
  }
  return json({ accepted: true, expiresAt });
}

async function deleteActivity(request: Request, env: Env, url: URL): Promise<Response> {
  const writer = await resolveWriter(request, env);
  if (!writer) return jsonError("Please sign in or reconnect the paired integration.", 401);

  const sourceKey = url.searchParams.get("sourceKey");
  const activityKey = url.searchParams.get("activityKey");
  if (!isSourceKey(sourceKey) ||
      (writer.sourceKey !== null && sourceKey !== writer.sourceKey) ||
      !activityKey ||
      !/^[A-Za-z0-9._:-]{1,64}$/.test(activityKey)) {
    return jsonError("Choose a valid activity to clear.", 400);
  }

  const response = await clearSourceActivity(writer.userId, sourceKey, activityKey, env);
  if (!response) return jsonError("Could not clear that activity.", 500);
  return json({ success: true, cleared: true });
}

async function revokeDevice(request: Request, env: Env, url: URL): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);
  const deviceId = url.searchParams.get("id") ?? "";
  if (!UUID_PATTERN.test(deviceId)) return jsonError("Choose a valid linked integration.", 400);

  // The activity table is keyed by user/source/activity, not device. Clear the
  // member's game-SDK activities before revoking this connector credential.
  const activitiesCleared = await supabaseRequest(
    env,
    `activity_presence?user_id=eq.${encodeURIComponent(userId)}&source_key=eq.game-sdk`,
    "DELETE"
  );
  if (!activitiesCleared.ok) return jsonError("Could not clear game activity before revoking this integration.", 500);

  const response = await supabaseRequest(
    env,
    `activity_source_devices?id=eq.${encodeURIComponent(deviceId)}&user_id=eq.${encodeURIComponent(userId)}`,
    "DELETE"
  );
  if (!response.ok) return jsonError("Could not revoke that integration.", 500);
  return json({ success: true, revoked: true, activitiesCleared: true });
}

async function canViewActivities(
  viewerId: string | null,
  targetUserId: string,
  visibility: Visibility,
  env: Env
): Promise<boolean> {
  if (viewerId === targetUserId) return true;
  if (visibility === "nobody") return false;
  if (visibility === "everyone") return true;
  if (!viewerId) return false;

  const [forward, reverse] = await Promise.all([
    supabaseRequest(
      env,
      `friendships?select=id&status=eq.accepted&requester_id=eq.${encodeURIComponent(viewerId)}&addressee_id=eq.${encodeURIComponent(targetUserId)}&limit=1`
    ),
    supabaseRequest(
      env,
      `friendships?select=id&status=eq.accepted&requester_id=eq.${encodeURIComponent(targetUserId)}&addressee_id=eq.${encodeURIComponent(viewerId)}&limit=1`
    ),
  ]);
  if (!forward.ok || !reverse.ok) throw new Error("Could not verify the friendship.");
  const [forwardRows, reverseRows] = await Promise.all([
    forward.json() as Promise<{ id: string }[]>,
    reverse.json() as Promise<{ id: string }[]>,
  ]);
  return forwardRows.length > 0 || reverseRows.length > 0;
}

async function getProfileActivities(request: Request, env: Env, url: URL): Promise<Response> {
  const targetUserId = url.searchParams.get("userId") ?? "";
  if (!UUID_PATTERN.test(targetUserId)) return jsonError("Choose a valid profile.", 400);

  const viewerId = await authenticate(request, env, newBudget());
  try {
    const settings = await readSettings(targetUserId, env);
    if (!settings.enabled || !await canViewActivities(viewerId, targetUserId, settings.visibility, env)) {
      return json({ activities: [] });
    }

    const response = await supabaseRequest(
      env,
      `activity_presence?select=source_key,activity_key,activity_type,app_id,app_name,details,state,started_at,updated_at,expires_at&user_id=eq.${encodeURIComponent(targetUserId)}&expires_at=gt.${encodeURIComponent(nowIso())}&order=updated_at.desc&limit=8`
    );
    if (!response.ok) throw new Error("Could not load profile activities.");
    const rows = await response.json() as {
      source_key: string; activity_key: string; activity_type: ActivityType; app_id: string;
      app_name: string; details: string; state: string; started_at: string; updated_at: string; expires_at: string;
    }[];
    return json({
      activities: rows.map((row) => ({
        sourceKey: row.source_key,
        activityKey: row.activity_key,
        activityType: row.activity_type,
        appId: row.app_id,
        appName: row.app_name,
        details: row.details,
        state: row.state,
        startedAt: row.started_at,
        updatedAt: row.updated_at,
        expiresAt: row.expires_at,
      })),
    });
  } catch {
    return json({ activities: [] });
  }
}

export async function handlePresence(request: Request, env: Env, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/presence/")) return null;

  if (url.pathname === "/api/presence/settings") {
    if (request.method === "GET") return getSettings(request, env);
    if (request.method === "PUT") return updateSettings(request, env);
    return methodNotAllowed();
  }

  if (url.pathname === "/api/presence/activity") {
    if (request.method === "PUT") return writeActivity(request, env);
    if (request.method === "DELETE") return deleteActivity(request, env, url);
    return methodNotAllowed();
  }

  if (url.pathname === "/api/presence/pairing") {
    if (request.method !== "POST") return methodNotAllowed();
    return createPairingCode(request, env);
  }

  if (url.pathname === "/api/presence/exchange") {
    if (request.method !== "POST") return methodNotAllowed();
    return exchangePairingCode(request, env);
  }

  if (url.pathname === "/api/presence/devices") {
    if (request.method !== "DELETE") return methodNotAllowed();
    return revokeDevice(request, env, url);
  }

  if (url.pathname === "/api/presence/profile") {
    if (request.method !== "GET") return methodNotAllowed();
    return getProfileActivities(request, env, url);
  }

  return null;
}
