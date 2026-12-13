import type { Env } from "../types.ts";
import { newBudget } from "../lib/budget.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { isRecord } from "../lib/validation.ts";

type Visibility = "everyone" | "friends" | "nobody";
type PresenceSettings = { enabled: boolean; visibility: Visibility };
type ActivityType = "game" | "app" | "music" | "custom";

const PRESENCE_LIFETIME_MS = 90 * 1000;
const SOURCE_KEYS = new Set(["manual", "android-usage", "mochy", "game-sdk"]);
const ACTIVITY_TYPES = new Set<ActivityType>(["game", "app", "music", "custom"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nowIso(): string {
  return new Date().toISOString();
}

function isVisibility(value: unknown): value is Visibility {
  return value === "everyone" || value === "friends" || value === "nobody";
}

function isSourceKey(value: unknown): value is string {
  return typeof value === "string" && SOURCE_KEYS.has(value);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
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

export async function cleanupExpiredPresence(env: Env): Promise<number> {
  const response = await supabaseRequest(
    env,
    `activity_presence?expires_at=lt.${encodeURIComponent(nowIso())}`,
    "DELETE"
  );
  if (!response.ok) throw new Error("Could not remove expired activity presence rows.");
  const deleted = Number(response.headers.get("Content-Range")?.split("/")[0]);
  return Number.isFinite(deleted) ? deleted : 0;
}

async function getSettings(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  try {
    return json(await readSettings(userId, env));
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

  // Clear any old rows before re-enabling, so a failed earlier delete cannot
  // resurrect an activity that the member already turned off.
  if (settings.enabled && !previous.enabled && !await clearActivities(userId, env)) {
    return jsonError("Could not clear older activity before enabling sharing. Please try again.", 500);
  }
  if (!await saveSettings(userId, env, settings)) {
    return jsonError("Could not save activity sharing settings.", 500);
  }
  if (!settings.enabled && !await clearActivities(userId, env)) {
    // It remains hidden because enabled=false; report the cleanup failure honestly.
    return jsonError("Sharing is off, but older activity could not be cleared yet. Please retry.", 500);
  }
  return json({ success: true, ...settings });
}

async function writeActivity(request: Request, env: Env): Promise<Response> {
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  const settings = await readSettings(userId, env).catch(() => null);
  if (!settings) return jsonError("Could not verify your activity-sharing settings.", 500);
  if (!settings.enabled) return json({ accepted: false, reason: "sharing_disabled" });

  const body = await readJson(request);
  if (!isRecord(body) ||
      !isSourceKey(body.sourceKey) ||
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
  // Do not accept a future start time; malformed or missing values start now.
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
      user_id: userId,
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
  const userId = await authenticate(request, env, newBudget());
  if (!userId) return jsonError("Please sign in again.", 401);

  const sourceKey = url.searchParams.get("sourceKey");
  const activityKey = url.searchParams.get("activityKey");
  if (!isSourceKey(sourceKey) || !activityKey || !/^[A-Za-z0-9._:-]{1,64}$/.test(activityKey)) {
    return jsonError("Choose a valid activity to clear.", 400);
  }

  const response = await supabaseRequest(
    env,
    `activity_presence?user_id=eq.${encodeURIComponent(userId)}&source_key=eq.${encodeURIComponent(sourceKey)}&activity_key=eq.${encodeURIComponent(activityKey)}`,
    "DELETE"
  );
  if (!response.ok) return jsonError("Could not clear that activity.", 500);
  return json({ success: true, cleared: true });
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

  // Public visibility works for signed-out visitors; Friends visibility requires a
  // valid MIZAKI session and an accepted friendship in either direction.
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
    // Fail closed: never return activity when settings or friendship checks fail.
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

  if (url.pathname === "/api/presence/profile") {
    if (request.method !== "GET") return methodNotAllowed();
    return getProfileActivities(request, env, url);
  }

  return null;
}
