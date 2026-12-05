import type { Ctx, Env } from "../types.ts";
import { withEdgeCache } from "../lib/cache.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { findRobloxUser, getRobloxProfile } from "../lib/roblox.ts";
import { authenticate, supabaseRequest } from "../lib/supabase.ts";
import { VERIFICATION_CODE_REGEX, validUsername } from "../lib/validation.ts";

const FETCH_TIMEOUT_MS = 8_000;
const VERIFICATION_MINUTES = 5;

async function readCount(response: Response): Promise<number | null> {
  if (!response.ok) return null;
  try {
    const data = (await response.json()) as { count?: number };
    return typeof data.count === "number" ? data.count : null;
  } catch {
    return null;
  }
}

function publicFetch(url: string): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

async function lookupUser(username: string): Promise<Response> {
  const user = await findRobloxUser(username);

  if (!user) return jsonError("Roblox user not found.", 404);

  const [profile, avatarResponse, friendsResponse, followersResponse, followingResponse] =
    await Promise.all([
      getRobloxProfile(user.id),
      publicFetch(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${user.id}&size=420x420&format=Png&isCircular=false`
      ).catch(() => null),
      publicFetch(`https://friends.roblox.com/v1/users/${user.id}/friends/count`).catch(() => null),
      publicFetch(`https://friends.roblox.com/v1/users/${user.id}/followers/count`).catch(() => null),
      publicFetch(`https://friends.roblox.com/v1/users/${user.id}/followings/count`).catch(() => null),
    ]);

  let avatarUrl: string | null = null;

  if (avatarResponse?.ok) {
    try {
      const avatarData = (await avatarResponse.json()) as { data?: { imageUrl?: string }[] };
      avatarUrl = avatarData.data?.[0]?.imageUrl ?? null;
    } catch {
      avatarUrl = null;
    }
  }

  const [friendsCount, followersCount, followingCount] = await Promise.all([
    friendsResponse ? readCount(friendsResponse) : null,
    followersResponse ? readCount(followersResponse) : null,
    followingResponse ? readCount(followingResponse) : null,
  ]);

  return json({
    id: user.id,
    username: user.name,
    displayName: user.displayName,
    description: profile.description ?? "",
    avatarUrl,
    created: profile.created ?? null,
    isBanned: profile.isBanned ?? false,
    hasVerifiedBadge: profile.hasVerifiedBadge ?? false,
    friendsCount,
    followersCount,
    followingCount,
    profileUrl: `https://www.roblox.com/users/${user.id}/profile`,
  });
}

type PresenceRecord = {
  userId?: number;
  userPresenceType?: number;
  lastLocation?: string;
  placeId?: number | null;
  rootPlaceId?: number | null;
  universeId?: number | null;
};

async function lookupPresence(userId: number): Promise<Response> {
  const presenceResponse = await fetch("https://presence.roblox.com/v1/presence/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userIds: [userId] }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!presenceResponse.ok) return jsonError("Roblox presence is currently unavailable.", 502);

  const presenceData = (await presenceResponse.json()) as { userPresences?: PresenceRecord[] };
  const presence = presenceData.userPresences?.[0];

  if (!presence) return json({ status: "unavailable" });

  let gameName: string | null = null;
  let gameUrl: string | null = null;
  let gameThumbnailUrl: string | null = null;
  let playing: number | null = null;
  let maxPlayers: number | null = null;
  let visits: number | null = null;
  let gameDescription: string | null = null;
  let creatorName: string | null = null;
  let genre: string | null = null;
  const universeId = presence.universeId;

  if (presence.userPresenceType === 2 && universeId) {
    try {
      const [gameResponse, thumbnailResponse] = await Promise.all([
        publicFetch(`https://games.roblox.com/v1/games?universeIds=${universeId}`),
        publicFetch(
          `https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png&isCircular=false`
        ).catch(() => null),
      ]);

      if (gameResponse.ok) {
        const gameData = (await gameResponse.json()) as {
          data?: {
            name?: string;
            rootPlaceId?: number;
            playing?: number;
            maxPlayers?: number;
            visits?: number;
            description?: string;
            genre?: string;
            creator?: { name?: string };
          }[];
        };
        const game = gameData.data?.[0];
        gameName = game?.name ?? null;
        playing = typeof game?.playing === "number" ? game.playing : null;
        maxPlayers = typeof game?.maxPlayers === "number" ? game.maxPlayers : null;
        visits = typeof game?.visits === "number" ? game.visits : null;
        gameDescription = game?.description ?? null;
        creatorName = game?.creator?.name ?? null;
        genre = game?.genre ?? null;
        const placeId = game?.rootPlaceId ?? presence.rootPlaceId ?? presence.placeId;
        if (placeId) gameUrl = `https://www.roblox.com/games/${placeId}`;
      }

      if (thumbnailResponse?.ok) {
        const thumbnailData = (await thumbnailResponse.json()) as {
          data?: { imageUrl?: string; state?: string }[];
        };
        gameThumbnailUrl = thumbnailData.data?.[0]?.imageUrl ?? null;
      }
    } catch {
      // Presence is still useful even if game details are unavailable.
    }
  }

  const status =
    presence.userPresenceType === 0
      ? "offline"
      : presence.userPresenceType === 1
        ? "online"
        : presence.userPresenceType === 2
          ? "in_game"
          : presence.userPresenceType === 3
            ? "in_studio"
            : "unavailable";

  return json({
    status,
    lastLocation: status === "in_game" ? (presence.lastLocation ?? null) : null,
    gameName,
    gameUrl,
    gameThumbnailUrl,
    playing,
    maxPlayers,
    visits,
    gameDescription,
    creatorName,
    genre,
  });
}

async function startVerification(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env);
  if (!memberId) return jsonError("Please sign in to MIZAKI first.", 401);

  const body = (await readJson(request)) as { username?: unknown } | null;

  if (!body || !validUsername(body.username)) {
    return jsonError("Enter a valid Roblox username.", 400);
  }

  const robloxUser = await findRobloxUser(body.username);
  if (!robloxUser) return jsonError("Roblox account not found.", 404);

  // Fail early, with a clear message, if another member already owns this Roblox account.
  const existing = await supabaseRequest(
    env,
    `profiles?select=id&roblox_user_id=eq.${robloxUser.id}&id=neq.${encodeURIComponent(memberId)}&limit=1`
  );

  if (existing.ok && ((await existing.json()) as unknown[]).length > 0) {
    return jsonError("That Roblox account is already linked to another MIZAKI member.", 409);
  }

  const code = `MIZAKI-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
  const expiresAt = new Date(Date.now() + VERIFICATION_MINUTES * 60 * 1000).toISOString();

  const save = await supabaseRequest(
    env,
    "roblox_link_verifications?on_conflict=user_id",
    "POST",
    {
      user_id: memberId,
      roblox_user_id: robloxUser.id,
      roblox_username: robloxUser.name,
      verification_code: code,
      expires_at: expiresAt,
    },
    "resolution=merge-duplicates,return=minimal"
  );

  if (!save.ok) {
    const details = await save.text();
    console.error("[roblox] could not save verification:", save.status, details.slice(0, 300));
    return jsonError("Could not start verification. Please try again.", 500);
  }

  return json({
    success: true,
    code,
    username: robloxUser.name,
    expiresAt,
    profileUrl: `https://www.roblox.com/users/${robloxUser.id}/profile`,
  });
}

async function confirmVerification(request: Request, env: Env): Promise<Response> {
  const memberId = await authenticate(request, env);
  if (!memberId) return jsonError("Please sign in to MIZAKI first.", 401);

  const result = await supabaseRequest(
    env,
    `roblox_link_verifications?user_id=eq.${encodeURIComponent(memberId)}&select=*`
  );

  if (!result.ok) return jsonError("Could not load verification.", 500);

  const records = (await result.json()) as {
    roblox_user_id: number;
    roblox_username: string;
    verification_code: string;
    expires_at: string;
  }[];

  const record = records[0];

  if (!record) return jsonError("Start a verification first.", 404);

  if (Date.now() > new Date(record.expires_at).getTime()) {
    await supabaseRequest(
      env,
      `roblox_link_verifications?user_id=eq.${encodeURIComponent(memberId)}`,
      "DELETE"
    );
    return jsonError("Your code expired. Generate a new one.", 410);
  }

  // Never accept a code that is not in the exact format the Worker issues.
  if (!VERIFICATION_CODE_REGEX.test(record.verification_code)) {
    return jsonError("Start a new verification to continue.", 400);
  }

  const robloxProfile = await getRobloxProfile(record.roblox_user_id);

  if (!(robloxProfile.description || "").includes(record.verification_code)) {
    return jsonError("Verification code not found in your Roblox profile description yet.", 400);
  }

  const verifiedAt = new Date().toISOString();

  const update = await supabaseRequest(
    env,
    `profiles?id=eq.${encodeURIComponent(memberId)}`,
    "PATCH",
    {
      roblox_user_id: record.roblox_user_id,
      roblox_username: record.roblox_username,
      roblox_verified_at: verifiedAt,
      roblox_badges_checked_at: null,
    },
    "return=representation"
  );

  if (!update.ok) {
    return jsonError(
      "Could not link this Roblox account. It may already be linked to another MIZAKI member.",
      409
    );
  }

  const updatedRows = (await update.json()) as unknown[];

  if (!updatedRows.length) return jsonError("Your MIZAKI profile could not be found.", 404);

  await supabaseRequest(
    env,
    `roblox_link_verifications?user_id=eq.${encodeURIComponent(memberId)}`,
    "DELETE"
  );

  return json({
    success: true,
    message: "Roblox account successfully linked!",
    robloxUserId: record.roblox_user_id,
    robloxUsername: record.roblox_username,
    verifiedAt,
  });
}

export async function handleRoblox(
  request: Request,
  env: Env,
  url: URL,
  ctx: Ctx
): Promise<Response | null> {
  const { pathname } = url;

  if (pathname === "/api/roblox/user") {
    if (request.method !== "GET") return methodNotAllowed();

    const username = url.searchParams.get("username")?.trim();
    if (!validUsername(username)) return jsonError("Enter a valid Roblox username.", 400);

    return withEdgeCache(request, ctx, 60, () => lookupUser(username));
  }

  if (pathname === "/api/roblox/presence") {
    if (request.method !== "GET") return methodNotAllowed();

    const userId = Number(url.searchParams.get("userId"));
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      return jsonError("A valid Roblox user ID is required.", 400);
    }

    return withEdgeCache(request, ctx, 15, () => lookupPresence(userId));
  }

  if (pathname === "/api/roblox/verification/start") {
    if (request.method !== "POST") return methodNotAllowed();
    return startVerification(request, env);
  }

  if (pathname === "/api/roblox/verification/confirm") {
    if (request.method !== "POST") return methodNotAllowed();
    return confirmVerification(request, env);
  }

  return null;
}
