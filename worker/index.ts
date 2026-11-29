
interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
}

interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
}

function json(data: unknown, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

async function authenticate(request: Request, env: Env) {
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return null;

  const response = await fetch(
    `${env.SUPABASE_URL}/auth/v1/user`,
    {
      headers: {
        apikey: env.SUPABASE_SECRET_KEY,
        Authorization: token,
      },
    }
  );

  if (!response.ok) return null;

  const user = await response.json() as { id?: string };
  return user.id || null;
}

async function findRobloxUser(username: string) {
  const lookup = await fetch(
    "https://users.roblox.com/v1/usernames/users",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usernames: [username],
        excludeBannedUsers: false,
      }),
    }
  );

  if (!lookup.ok) throw new Error("Roblox lookup failed.");

  const data = await lookup.json() as { data?: RobloxUser[] };
  return data.data?.[0] || null;
}

async function getRobloxProfile(id: number) {
  const response = await fetch(
    `https://users.roblox.com/v1/users/${id}`
  );

  if (!response.ok) throw new Error("Roblox profile unavailable.");

  return await response.json() as {
    description?: string;
    created?: string;
    isBanned?: boolean;
    hasVerifiedBadge?: boolean;
  };
}

function validUsername(value: unknown): value is string {
  return typeof value === "string" &&
    value.length >= 3 &&
    value.length <= 20 &&
    /^[a-zA-Z0-9_]+$/.test(value);
}

async function supabaseRequest(
  env: Env,
  path: string,
  method = "GET",
  body?: unknown,
  prefer?: string
) {
  const headers: Record<string, string> = {
    apikey: env.SUPABASE_SECRET_KEY,
    Authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`,
    "Content-Type": "application/json",
  };

  if (prefer) headers.Prefer = prefer;

  return fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    try {
      if (url.pathname === "/api/debug/config") {
        return json({
          supabaseUrlPresent: Boolean(env.SUPABASE_URL),
          supabaseSecretPresent: Boolean(env.SUPABASE_SECRET_KEY),
        }, 200, origin);
      }

      // Securely check whether the signed-in member is an Owner or Admin
      if (url.pathname === "/api/admin/me") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
          return json({ error: "Server configuration is incomplete." }, 500, origin);
        }

        const memberId = await authenticate(request, env);

        if (!memberId) {
          return json({ error: "Please sign in first." }, 401, origin);
        }

        const adminResponse = await supabaseRequest(
          env,
          `achievement_admins?select=role&user_id=eq.${encodeURIComponent(memberId)}&limit=1`
        );

        if (!adminResponse.ok) {
          return json({ error: "Could not verify admin permissions." }, 500, origin);
        }

        const admins = await adminResponse.json() as {
          role: string;
        }[];

        const role = admins[0]?.role;

        if (role !== "owner" && role !== "admin") {
          return json({
            authorized: false,
            role: null,
          }, 403, origin);
        }

        return json({
          authorized: true,
          role,
        }, 200, origin);
      }

      // Public Roblox player lookup
      if (url.pathname === "/api/roblox/user") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const username = url.searchParams.get("username")?.trim();

        if (!validUsername(username)) {
          return json({ error: "Enter a valid Roblox username." }, 400, origin);
        }

        const user = await findRobloxUser(username);

        if (!user) {
          return json({ error: "Roblox user not found." }, 404, origin);
        }

        const [profileResponse, avatarResponse] = await Promise.all([
          getRobloxProfile(user.id),
          fetch(
            `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${user.id}&size=420x420&format=Png&isCircular=false`
          ),
        ]);

        let avatarUrl: string | null = null;

        if (avatarResponse.ok) {
          const avatarData = await avatarResponse.json() as {
            data?: { imageUrl?: string }[];
          };
          avatarUrl = avatarData.data?.[0]?.imageUrl ?? null;
        }

        return json({
          id: user.id,
          username: user.name,
          displayName: user.displayName,
          description: profileResponse.description ?? "",
          avatarUrl,
          created: profileResponse.created ?? null,
          isBanned: profileResponse.isBanned ?? false,
          hasVerifiedBadge: profileResponse.hasVerifiedBadge ?? false,
          profileUrl: `https://www.roblox.com/users/${user.id}/profile`,
        }, 200, origin);
      }

      // Generate a Roblox verification code
      if (url.pathname === "/api/roblox/verification/start") {
        if (request.method !== "POST") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
          return json({ error: "Server configuration is incomplete." }, 500, origin);
        }

        const memberId = await authenticate(request, env);

        if (!memberId) {
          return json({ error: "Please sign in to MIZAKI first." }, 401, origin);
        }

        const body = await request.json() as { username?: unknown };

        if (!validUsername(body.username)) {
          return json({ error: "Enter a valid Roblox username." }, 400, origin);
        }

        const robloxUser = await findRobloxUser(body.username);

        if (!robloxUser) {
          return json({ error: "Roblox account not found." }, 404, origin);
        }

        const code = `MIZAKI-${crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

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

          return json({
            error: "Supabase rejected verification creation.",
            status: save.status,
            details: details.slice(0, 1000),
          }, 500, origin);
        }

        return json({
          success: true,
          code,
          username: robloxUser.name,
          expiresAt,
          profileUrl: `https://www.roblox.com/users/${robloxUser.id}/profile`,
        }, 200, origin);
      }

      // Confirm Roblox ownership
      if (url.pathname === "/api/roblox/verification/confirm") {
        if (request.method !== "POST") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
          return json({ error: "Server configuration is incomplete." }, 500, origin);
        }

        const memberId = await authenticate(request, env);

        if (!memberId) {
          return json({ error: "Please sign in to MIZAKI first." }, 401, origin);
        }

        const result = await supabaseRequest(
          env,
          `roblox_link_verifications?user_id=eq.${encodeURIComponent(memberId)}&select=*`
        );

        if (!result.ok) {
          return json({ error: "Could not load verification." }, 500, origin);
        }

        const records = await result.json() as {
          roblox_user_id: number;
          roblox_username: string;
          verification_code: string;
          expires_at: string;
        }[];

        const record = records[0];

        if (!record) {
          return json({ error: "Start a verification first." }, 404, origin);
        }

        if (Date.now() > new Date(record.expires_at).getTime()) {
          await supabaseRequest(
            env,
            `roblox_link_verifications?user_id=eq.${encodeURIComponent(memberId)}`,
            "DELETE"
          );
          return json({ error: "Your code expired. Generate a new one." }, 410, origin);
        }

        const robloxProfile = await getRobloxProfile(record.roblox_user_id);

        if (!(robloxProfile.description || "").includes(record.verification_code)) {
          return json({
            error: "Verification code not found in your Roblox profile description yet."
          }, 400, origin);
        }

        const update = await supabaseRequest(
          env,
          `profiles?id=eq.${encodeURIComponent(memberId)}`,
          "PATCH",
          {
            roblox_user_id: record.roblox_user_id,
            roblox_username: record.roblox_username,
            roblox_verified_at: new Date().toISOString(),
          },
          "return=representation"
        );

        if (!update.ok) {
          return json({
            error: "Could not link this Roblox account. It may already be linked to another MIZAKI member."
          }, 409, origin);
        }

        const updatedRows = await update.json() as unknown[];

        if (!updatedRows.length) {
          return json({ error: "Your MIZAKI profile could not be found." }, 404, origin);
        }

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
          verifiedAt: new Date().toISOString(),
        }, 200, origin);
      }

      // Check and award automatic achievements
      if (url.pathname === "/api/achievements/check") {
        if (request.method !== "POST") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const memberId = await authenticate(request, env);

        if (!memberId) {
          return json({ error: "Please sign in first." }, 401, origin);
        }

        const [definitionsResponse, profileResponse] =
          await Promise.all([
            supabaseRequest(
              env,
              "achievement_definitions?select=id,requirement_type,award_mode,is_active&is_active=eq.true&award_mode=eq.automatic"
            ),
            supabaseRequest(
              env,
              `profiles?id=eq.${encodeURIComponent(memberId)}&select=username,display_name,roblox_user_id`
            ),
          ]);

        if (!definitionsResponse.ok || !profileResponse.ok) {
          return json({ error: "Could not check achievements." }, 500, origin);
        }

        const definitions = await definitionsResponse.json() as {
          id: string;
          requirement_type: string;
          award_mode: string;
          is_active: boolean;
        }[];

        const profiles = await profileResponse.json() as {
          username: string | null;
          display_name: string | null;
          roblox_user_id: number | string | null;
        }[];

        const profile = profiles[0];

        const eligible = definitions.filter((achievement) => {
          if (achievement.requirement_type === "account_created") {
            return true;
          }

          if (achievement.requirement_type === "profile_complete") {
            return Boolean(
              profile?.username?.trim() &&
              profile?.display_name?.trim()
            );
          }

          if (achievement.requirement_type === "roblox_linked") {
            return Boolean(profile?.roblox_user_id);
          }

          return false;
        });

        if (eligible.length === 0) {
          return json({ success: true, awarded: 0 }, 200, origin);
        }

        const awardResponse = await supabaseRequest(
          env,
          "user_achievements?on_conflict=user_id,achievement_id",
          "POST",
          eligible.map((achievement) => ({
            user_id: memberId,
            achievement_id: achievement.id,
          })),
          "resolution=ignore-duplicates,return=representation"
        );

        if (!awardResponse.ok) {
          return json({ error: "Could not award achievements." }, 500, origin);
        }

        const awarded = await awardResponse.json() as unknown[];

        return json({
          success: true,
          awarded: awarded.length,
        }, 200, origin);
      }

      // Return only secret achievements this member has earned
      if (url.pathname === "/api/achievements/earned-secrets") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const userId = url.searchParams.get("user_id") || "";

        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
          return json({ error: "A valid member ID is required." }, 400, origin);
        }

        const earnedResponse = await supabaseRequest(
          env,
          `user_achievements?select=achievement_id,unlocked_at&user_id=eq.${encodeURIComponent(userId)}`
        );

        if (!earnedResponse.ok) {
          return json({ error: "Could not load earned achievements." }, 500, origin);
        }

        const earned = await earnedResponse.json() as {
          achievement_id: string;
          unlocked_at: string;
        }[];

        if (earned.length === 0) {
          return json({ success: true, achievements: [] }, 200, origin);
        }

        const ids = earned
          .map((item) => item.achievement_id)
          .filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

        if (ids.length === 0) {
          return json({ success: true, achievements: [] }, 200, origin);
        }

        const definitionsResponse = await supabaseRequest(
          env,
          `achievement_definitions?select=id,name,description,category,rarity,icon,is_secret&id=in.(${ids.join(",")})&is_secret=eq.true`
        );

        if (!definitionsResponse.ok) {
          return json({ error: "Could not load secret achievement details." }, 500, origin);
        }

        const secretDefinitions = await definitionsResponse.json() as {
          id: string;
          name: string;
          description: string;
          category: string;
          rarity: string;
          icon: string;
          is_secret: boolean;
        }[];

        const unlockedAt = new Map(
          earned.map((item) => [item.achievement_id, item.unlocked_at])
        );

        return json({
          success: true,
          achievements: secretDefinitions.map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            category: item.category,
            rarity: item.rarity,
            icon: item.icon,
            unlocked_at: unlockedAt.get(item.id) || null,
          })),
        }, 200, origin);
      }

      if (url.pathname.startsWith("/api/")) {
        return json({ error: "API endpoint not found." }, 404, origin);
      }

      return env.ASSETS.fetch(request);
    } catch {
      return json({ error: "Something went wrong. Please try again." }, 500, origin);
    }
  },
};
