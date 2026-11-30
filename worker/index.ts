
interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  ROBLOX_API_KEY: string;
}

interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
}

interface AchievementInput {
  slug?: string;
  name?: string;
  description?: string;
  category?: string;
  rarity?: string;
  icon?: string;
  requirement_type?: string;
  requirement_value?: Record<string, unknown>;
  award_mode?: string;
  is_secret?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(data: unknown, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" &&
    value !== null &&
    !Array.isArray(value);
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

async function requireAdmin(request: Request, env: Env) {
  const memberId = await authenticate(request, env);

  if (!memberId) {
    return {
      memberId: null,
      role: null,
      error: "Please sign in first.",
      status: 401,
    };
  }

  const response = await supabaseRequest(
    env,
    `achievement_admins?select=role&user_id=eq.${encodeURIComponent(memberId)}&limit=1`
  );

  if (!response.ok) {
    return {
      memberId: null,
      role: null,
      error: "Could not verify admin permissions.",
      status: 500,
    };
  }

  const admins = await response.json() as { role: string }[];
  const role = admins[0]?.role;

  if (role !== "owner" && role !== "admin") {
    return {
      memberId: null,
      role: null,
      error: "You do not have permission to access this feature.",
      status: 403,
    };
  }

  return {
    memberId,
    role,
    error: null,
    status: 200,
  };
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

async function fetchRobloxInventoryPage(url: string, apiKey: string): Promise<Response> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "x-api-key": apiKey },
        signal: AbortSignal.timeout(15000),
      });

      if (
        response.ok ||
        (response.status < 500 && response.status !== 429) ||
        attempt === maxAttempts
      ) {
        return response;
      }

      console.warn(
        `[Roblox milestone sweep] Inventory API returned ${response.status}; retrying attempt ${attempt + 1}/${maxAttempts}.`
      );
    } catch (error) {
      if (attempt === maxAttempts) throw error;

      console.warn(
        `[Roblox milestone sweep] Inventory API request failed; retrying attempt ${attempt + 1}/${maxAttempts}.`,
        error instanceof Error ? error.message : "Unknown request error."
      );
    }

    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }

  throw new Error("Roblox Inventory API request failed after retries.");
}

async function getRobloxBadgeCount(userId: number, apiKey: string): Promise<number> {
  let count = 0;
  let pageToken: string | null = null;
  let pages = 0;

  do {
    const params = new URLSearchParams({
      filter: "badges=true",
      maxPageSize: "100",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const response = await fetchRobloxInventoryPage(
      `https://apis.roblox.com/cloud/v2/users/${userId}/inventory-items?${params.toString()}`,
      apiKey
    );

    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `Roblox Inventory API failed (${response.status}): ${details.slice(0, 400)}`
      );
    }

    const page = await response.json() as {
      inventoryItems?: unknown[];
      nextPageToken?: string | null;
    };

    const items = page.inventoryItems || [];
    count += items.length;
    pageToken = page.nextPageToken || null;
    pages += 1;

    // Roblox may return an empty final page with a token after an exact page-size match.
    if (items.length === 0) break;

    if (pages >= 1000 && pageToken) {
      throw new Error("Roblox badge count exceeded the safe pagination limit.");
    }
  } while (pageToken);

  return count;
}

async function awardRobloxMilestones(
  env: Env,
  memberId: string,
  robloxUserId: number | string,
  definitions: {
    id: string;
    requirement_value: Record<string, unknown>;
  }[]
): Promise<number> {
  const milestones = definitions.filter((achievement) => {
    const target = Number(achievement.requirement_value?.count);
    return Number.isSafeInteger(target) && target > 0;
  });

  if (milestones.length === 0) return 0;

  if (!env.ROBLOX_API_KEY) {
    throw new Error("ROBLOX_API_KEY is missing from Worker secrets.");
  }

  const badgeCount = await getRobloxBadgeCount(
    Number(robloxUserId),
    env.ROBLOX_API_KEY
  );
  const progressResponse = await supabaseRequest(
    env,
    "achievement_progress?on_conflict=user_id,achievement_id",
    "POST",
    milestones.map((achievement) => ({
      user_id: memberId,
      achievement_id: achievement.id,
      current_value: badgeCount,
      updated_at: new Date().toISOString(),
    })),
    "resolution=merge-duplicates,return=minimal"
  );

  if (!progressResponse.ok) {
    const details = await progressResponse.text();
    throw new Error(
      `Could not save Roblox badge-count progress (${progressResponse.status}): ${details.slice(0, 500)}`
    );
  }

  const eligible = milestones.filter(
    (achievement) => badgeCount >= Number(achievement.requirement_value.count)
  );

  if (eligible.length === 0) return 0;

  const response = await supabaseRequest(
    env,
    "user_achievements?on_conflict=user_id,achievement_id",
    "POST",
    eligible.map((achievement) => ({
      user_id: memberId,
      achievement_id: achievement.id,
      metadata: {
        award_source: "roblox_badge_count",
        roblox_badge_count: badgeCount,
      },
    })),
    "resolution=ignore-duplicates,return=representation"
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Could not save Roblox badge-count achievements (${response.status}): ${details.slice(0, 500)}`);
  }

  const awarded = await response.json() as unknown[];
  return awarded.length;
}

async function runRobloxMilestoneSweep(env: Env): Promise<number> {
  console.log("[Roblox milestone sweep] Started.");

  const definitionsResponse = await supabaseRequest(
    env,
    "achievement_definitions?select=id,requirement_value&requirement_type=eq.roblox_badge_count&award_mode=eq.automatic&is_active=eq.true"
  );

  if (!definitionsResponse.ok) {
    throw new Error("Could not load Roblox milestone definitions.");
  }

  const definitions = await definitionsResponse.json() as {
    id: string;
    requirement_value: Record<string, unknown>;
  }[];

  console.log(
    `[Roblox milestone sweep] Loaded ${definitions.length} active automatic milestone(s).`
  );

  if (definitions.length === 0) {
    console.log("[Roblox milestone sweep] Finished: no active milestones configured.");
    return 0;
  }

  let awarded = 0;
  let profilesChecked = 0;
  let profileFailures = 0;
  let offset = 0;
  const pageSize = 500;

  while (true) {
    const profilesResponse = await supabaseRequest(
      env,
      `profiles?select=id,roblox_user_id&roblox_user_id=not.is.null&order=id.asc&limit=${pageSize}&offset=${offset}`
    );

    if (!profilesResponse.ok) {
      throw new Error("Could not load linked Roblox profiles.");
    }

    const profiles = await profilesResponse.json() as {
      id: string;
      roblox_user_id: number | string;
    }[];

    if (profiles.length === 0) break;

    for (let i = 0; i < profiles.length; i += 5) {
      const batch = profiles.slice(i, i + 5);
      const results = await Promise.allSettled(
        batch.map((profile) =>
          awardRobloxMilestones(env, profile.id, profile.roblox_user_id, definitions)
        )
      );

      for (let j = 0; j < results.length; j += 1) {
        profilesChecked += 1;
        const result = results[j];

        if (result.status === "fulfilled") {
          awarded += result.value;
        } else {
          profileFailures += 1;
          const reason = result.reason instanceof Error
            ? result.reason.message
            : "Unknown profile check error.";
          console.error(
            "[Roblox milestone sweep] A linked profile check failed:",
            reason
          );
        }
      }
    }

    if (profiles.length < pageSize) break;
    offset += pageSize;
  }

  console.log(
    `[Roblox milestone sweep] Finished. Profiles checked: ${profilesChecked}; profile failures: ${profileFailures}; achievements awarded: ${awarded}.`
  );

  return awarded;
}

function validUsername(value: unknown): value is string {
  return typeof value === "string" &&
    value.length >= 3 &&
    value.length <= 20 &&
    /^[a-zA-Z0-9_]+$/.test(value);
}

function validAchievementInput(
  input: unknown,
  partial = false
): { data?: AchievementInput; error?: string } {
  if (!isRecord(input)) {
    return { error: "Invalid achievement data." };
  }

  const data: AchievementInput = {};

  if (!partial || "slug" in input) {
    if (
      typeof input.slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug) ||
      input.slug.length > 80
    ) {
      return {
        error: "Slug must use lowercase letters, numbers, and hyphens.",
      };
    }
    data.slug = input.slug;
  }

  if (!partial || "name" in input) {
    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.length > 100
    ) {
      return { error: "Enter an achievement name (maximum 100 characters)." };
    }
    data.name = input.name.trim();
  }

  if ("description" in input || !partial) {
    if (
      input.description !== undefined &&
      (typeof input.description !== "string" ||
        input.description.length > 1000)
    ) {
      return { error: "Description must be 1000 characters or fewer." };
    }
    data.description = typeof input.description === "string"
      ? input.description
      : "";
  }

  if ("category" in input || !partial) {
    if (
      input.category !== undefined &&
      (typeof input.category !== "string" ||
        !input.category.trim() ||
        input.category.length > 60)
    ) {
      return { error: "Enter a valid category." };
    }
    data.category = typeof input.category === "string"
      ? input.category.trim()
      : "Community";
  }

  if ("rarity" in input || !partial) {
    if (
      input.rarity !== undefined &&
      (typeof input.rarity !== "string" ||
        !input.rarity.trim() ||
        input.rarity.length > 40)
    ) {
      return { error: "Enter a valid rarity." };
    }
    data.rarity = typeof input.rarity === "string"
      ? input.rarity.trim()
      : "Common";
  }

  if ("icon" in input || !partial) {
    if (
      input.icon !== undefined &&
      (typeof input.icon !== "string" ||
        !input.icon.trim() ||
        input.icon.length > 1000)
    ) {
      return { error: "Icon must be a non-empty string." };
    }
    data.icon = typeof input.icon === "string" ? input.icon.trim() : "🏆";
  }

  if ("requirement_type" in input || !partial) {
    const supportedRequirementTypes = [
      "manual",
      "account_created",
      "profile_complete",
      "roblox_linked",
      "roblox_badge_count",
    ];

    if (
      typeof input.requirement_type !== "string" ||
      !supportedRequirementTypes.includes(input.requirement_type)
    ) {
      return {
        error: "Unsupported requirement type. Choose a supported MIZAKI requirement.",
      };
    }

    data.requirement_type = input.requirement_type;
  }

  if ("requirement_value" in input || !partial) {
    if (
      input.requirement_value !== undefined &&
      !isRecord(input.requirement_value)
    ) {
      return { error: "Requirement value must be an object." };
    }
    data.requirement_value = isRecord(input.requirement_value)
      ? input.requirement_value
      : {};
  }

  if ("award_mode" in input || !partial) {
    if (
      input.award_mode !== "automatic" &&
      input.award_mode !== "manual"
    ) {
      return { error: "Award mode must be automatic or manual." };
    }
    data.award_mode = input.award_mode;
  }

  if (
    partial &&
    ( "requirement_type" in input || "award_mode" in input) &&
    (!("requirement_type" in input) || !("award_mode" in input))
  ) {
    return {
      error: "When changing a requirement type or award mode, submit both fields together.",
    };
  }

  const effectiveRequirementType = data.requirement_type;
  const effectiveAwardMode = data.award_mode;

  if (
    effectiveRequirementType !== undefined &&
    effectiveAwardMode !== undefined
  ) {
    const expectedAwardMode = effectiveRequirementType === "manual"
      ? "manual"
      : "automatic";

    if (effectiveAwardMode !== expectedAwardMode) {
      return {
        error: effectiveRequirementType === "manual"
          ? "Manual requirements must use manual award mode."
          : "This requirement type must use automatic award mode.",
      };
    }
  }

  if (
    data.requirement_type === "roblox_badge_count" &&
    (!isRecord(data.requirement_value) ||
      !Number.isSafeInteger(data.requirement_value.count) ||
      Number(data.requirement_value.count) <= 0)
  ) {
    return {
      error: "Roblox badge count requirements need a positive whole-number count.",
    };
  }

  for (const field of ["is_secret", "is_active"] as const) {
    if (field in input || !partial) {
      if (input[field] !== undefined && typeof input[field] !== "boolean") {
        return { error: `${field} must be true or false.` };
      }
      data[field] = typeof input[field] === "boolean"
        ? input[field]
        : field === "is_active";
    }
  }

  if ("sort_order" in input || !partial) {
    if (
      input.sort_order !== undefined &&
      (!Number.isInteger(input.sort_order) ||
        (input.sort_order as number) < 0 ||
        (input.sort_order as number) > 1000000)
    ) {
      return { error: "Sort order must be a positive whole number." };
    }
    data.sort_order = typeof input.sort_order === "number"
      ? input.sort_order
      : 0;
  }

  return { data };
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
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext
  ): Promise<void> {
    console.log("[Roblox milestone cron] Scheduled invocation received.");

    try {
      await runRobloxMilestoneSweep(env);
    } catch (error) {
      console.error(
        "[Roblox milestone cron] Sweep failed:",
        error instanceof Error ? error.message : "Unknown sweep error."
      );
      throw error;
    }
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    try {
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
        if (url.pathname.startsWith("/api/")) {
          return json(
            { error: "Server configuration is incomplete." },
            500,
            origin
          );
        }
      }

      if (url.pathname === "/api/debug/config") {
        return json({
          supabaseUrlPresent: Boolean(env.SUPABASE_URL),
          supabaseSecretPresent: Boolean(env.SUPABASE_SECRET_KEY),
        }, 200, origin);
      }

      // Check Owner/Admin permissions
      if (url.pathname === "/api/admin/me") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const admin = await requireAdmin(request, env);

        if (admin.error) {
          return json(
            { error: admin.error, authorized: false },
            admin.status,
            origin
          );
        }

        return json({
          authorized: true,
          role: admin.role,
        }, 200, origin);
      }

      // Admin Achievement Studio: list achievements
      if (url.pathname === "/api/admin/achievements") {
        const admin = await requireAdmin(request, env);

        if (admin.error) {
          return json({ error: admin.error }, admin.status, origin);
        }

        if (request.method === "GET") {
          const response = await supabaseRequest(
            env,
            "achievement_definitions?select=*&order=sort_order.asc,created_at.desc"
          );

          if (!response.ok) {
            return json({ error: "Could not load achievements." }, 500, origin);
          }

          return json({
            success: true,
            achievements: await response.json(),
          }, 200, origin);
        }

        if (request.method === "POST") {
          const body = await request.json();
          const validation = validAchievementInput(body);

          if (validation.error || !validation.data) {
            return json({ error: validation.error }, 400, origin);
          }

          const response = await supabaseRequest(
            env,
            "achievement_definitions",
            "POST",
            {
              ...validation.data,
              created_by: admin.memberId,
              updated_at: new Date().toISOString(),
            },
            "return=representation"
          );

          if (!response.ok) {
            const details = await response.text();

            if (response.status === 409) {
              return json({ error: "That achievement slug already exists." }, 409, origin);
            }

            return json({
              error: "Could not create achievement.",
              details: details.slice(0, 500),
            }, 500, origin);
          }

          const created = await response.json();

          return json({
            success: true,
            achievement: Array.isArray(created) ? created[0] : created,
          }, 201, origin);
        }

        return json({ error: "Method not allowed." }, 405, origin);
      }

      // Admin Achievement Studio: edit or archive one achievement
      const achievementMatch = url.pathname.match(
        /^\/api\/admin\/achievements\/([0-9a-f-]{36})$/i
      );

      if (achievementMatch) {
        const admin = await requireAdmin(request, env);

        if (admin.error) {
          return json({ error: admin.error }, admin.status, origin);
        }

        const achievementId = achievementMatch[1];

        if (!UUID_REGEX.test(achievementId)) {
          return json({ error: "Invalid achievement ID." }, 400, origin);
        }

        if (request.method === "PATCH") {
          const body = await request.json();
          const validation = validAchievementInput(body, true);

          if (
            validation.error ||
            !validation.data ||
            Object.keys(validation.data).length === 0
          ) {
            return json({
              error: validation.error || "No changes provided.",
            }, 400, origin);
          }

          const response = await supabaseRequest(
            env,
            `achievement_definitions?id=eq.${encodeURIComponent(achievementId)}`,
            "PATCH",
            {
              ...validation.data,
              updated_at: new Date().toISOString(),
            },
            "return=representation"
          );

          if (!response.ok) {
            const details = await response.text();
            return json({
              error: "Could not update achievement.",
              details: details.slice(0, 500),
            }, 500, origin);
          }

          const updated = await response.json() as unknown[];

          if (updated.length === 0) {
            return json({ error: "Achievement not found." }, 404, origin);
          }

          return json({
            success: true,
            achievement: updated[0],
          }, 200, origin);
        }

        // Archive instead of deleting earned achievement history
        if (request.method === "DELETE") {
          const response = await supabaseRequest(
            env,
            `achievement_definitions?id=eq.${encodeURIComponent(achievementId)}`,
            "PATCH",
            {
              is_active: false,
              updated_at: new Date().toISOString(),
            },
            "return=representation"
          );

          if (!response.ok) {
            return json({ error: "Could not archive achievement." }, 500, origin);
          }

          const archived = await response.json() as unknown[];

          if (archived.length === 0) {
            return json({ error: "Achievement not found." }, 404, origin);
          }

          return json({
            success: true,
            message: "Achievement archived. Existing earned records were preserved.",
          }, 200, origin);
        }

        return json({ error: "Method not allowed." }, 405, origin);
      }

      // Admin: search MIZAKI members
      if (url.pathname === "/api/admin/members") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const admin = await requireAdmin(request, env);

        if (admin.error) {
          return json({ error: admin.error }, admin.status, origin);
        }

        const query = (url.searchParams.get("q") || "").trim();

        if (query.length < 2 || query.length > 40) {
          return json({
            error: "Search must be between 2 and 40 characters.",
          }, 400, origin);
        }

        const safeQuery = query.replace(/[(),.*]/g, "");

        if (!safeQuery) {
          return json({ success: true, members: [] }, 200, origin);
        }

        const filter = encodeURIComponent(
          `or=(username.ilike.*${safeQuery}*,display_name.ilike.*${safeQuery}*)`
        );

        const response = await supabaseRequest(
          env,
          `profiles?select=id,username,display_name,avatar_url&${filter}&limit=20&order=username.asc`
        );

        if (!response.ok) {
          return json({ error: "Could not search members." }, 500, origin);
        }

        return json({
          success: true,
          members: await response.json(),
        }, 200, origin);
      }

      // Admin: manually award or revoke an achievement
      if (url.pathname === "/api/admin/awards") {
        const admin = await requireAdmin(request, env);

        if (admin.error) {
          return json({ error: admin.error }, admin.status, origin);
        }

        if (request.method !== "POST" && request.method !== "DELETE") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const body = await request.json() as {
          user_id?: unknown;
          achievement_id?: unknown;
        };

        if (
          typeof body.user_id !== "string" ||
          !UUID_REGEX.test(body.user_id) ||
          typeof body.achievement_id !== "string" ||
          !UUID_REGEX.test(body.achievement_id)
        ) {
          return json({
            error: "Valid member and achievement IDs are required.",
          }, 400, origin);
        }

        const userId = body.user_id;
        const achievementId = body.achievement_id;

        if (request.method === "POST") {
          const definitionResponse = await supabaseRequest(
            env,
            `achievement_definitions?select=id,is_active&id=eq.${encodeURIComponent(achievementId)}&limit=1`
          );

          if (!definitionResponse.ok) {
            return json({ error: "Could not verify achievement." }, 500, origin);
          }

          const definitions = await definitionResponse.json() as {
            id: string;
            is_active: boolean;
          }[];

          if (!definitions[0] || !definitions[0].is_active) {
            return json({
              error: "Achievement not found or is archived.",
            }, 404, origin);
          }

          const response = await supabaseRequest(
            env,
            "user_achievements?on_conflict=user_id,achievement_id",
            "POST",
            {
              user_id: userId,
              achievement_id: achievementId,
              metadata: {
                awarded_by: admin.memberId,
                award_source: "admin",
              },
            },
            "resolution=ignore-duplicates,return=representation"
          );

          if (!response.ok) {
            return json({ error: "Could not award achievement." }, 500, origin);
          }

          const awarded = await response.json() as unknown[];

          return json({
            success: true,
            alreadyAwarded: awarded.length === 0,
            message: awarded.length > 0
              ? "Achievement awarded successfully."
              : "This member already has this achievement.",
          }, 200, origin);
        }

        const response = await supabaseRequest(
          env,
          `user_achievements?user_id=eq.${encodeURIComponent(userId)}&achievement_id=eq.${encodeURIComponent(achievementId)}`,
          "DELETE",
          undefined,
          "return=representation"
        );

        if (!response.ok) {
          return json({ error: "Could not revoke achievement." }, 500, origin);
        }

        const removed = await response.json() as unknown[];

        return json({
          success: true,
          revoked: removed.length > 0,
          message: removed.length > 0
            ? "Achievement revoked successfully."
            : "This member did not have that achievement.",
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

        const [profileResponse, avatarResponse, friendsResponse, followersResponse, followingResponse] = await Promise.all([
          getRobloxProfile(user.id),
          fetch(
            `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${user.id}&size=420x420&format=Png&isCircular=false`
          ),
          fetch(`https://friends.roblox.com/v1/users/${user.id}/friends/count`),
          fetch(`https://friends.roblox.com/v1/users/${user.id}/followers/count`),
          fetch(`https://friends.roblox.com/v1/users/${user.id}/followings/count`),
        ]);

        let avatarUrl: string | null = null;

        if (avatarResponse.ok) {
          const avatarData = await avatarResponse.json() as {
            data?: { imageUrl?: string }[];
          };
          avatarUrl = avatarData.data?.[0]?.imageUrl ?? null;
        }

        async function readCount(response: Response): Promise<number | null> {
          if (!response.ok) return null;
          try {
            const data = await response.json() as { count?: number };
            return typeof data.count === "number" ? data.count : null;
          } catch {
            return null;
          }
        }

        const [friendsCount, followersCount, followingCount] = await Promise.all([
          readCount(friendsResponse),
          readCount(followersResponse),
          readCount(followingResponse),
        ]);

        return json({
          id: user.id,
          username: user.name,
          displayName: user.displayName,
          description: profileResponse.description ?? "",
          avatarUrl,
          created: profileResponse.created ?? null,
          isBanned: profileResponse.isBanned ?? false,
          hasVerifiedBadge: profileResponse.hasVerifiedBadge ?? false,
          friendsCount,
          followersCount,
          followingCount,
          profileUrl: `https://www.roblox.com/users/${user.id}/profile`,
        }, 200, origin);
      }

      // Public Roblox presence lookup
      if (url.pathname === "/api/roblox/presence") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const userId = Number(url.searchParams.get("userId"));
        if (!Number.isSafeInteger(userId) || userId <= 0) {
          return json({ error: "A valid Roblox user ID is required." }, 400, origin);
        }

        const presenceResponse = await fetch(
          "https://presence.roblox.com/v1/presence/users",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userIds: [userId] }),
          }
        );

        if (!presenceResponse.ok) {
          return json({ error: "Roblox presence is currently unavailable." }, 502, origin);
        }

        const presenceData = await presenceResponse.json() as {
          userPresences?: {
            userId?: number;
            userPresenceType?: number;
            lastLocation?: string;
            placeId?: number | null;
            rootPlaceId?: number | null;
            universeId?: number | null;
          }[];
        };
        const presence = presenceData.userPresences?.[0];

        if (!presence) {
          return json({ status: "unavailable" }, 200, origin);
        }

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
            const gameResponse = await fetch(
              `https://games.roblox.com/v1/games?universeIds=${universeId}`
            );
            if (gameResponse.ok) {
              const gameData = await gameResponse.json() as {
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

              try {
                const thumbnailResponse = await fetch(
                  `https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png&isCircular=false`
                );
                if (thumbnailResponse.ok) {
                  const thumbnailData = await thumbnailResponse.json() as {
                    data?: { imageUrl?: string; state?: string }[];
                  };
                  gameThumbnailUrl = thumbnailData.data?.[0]?.imageUrl ?? null;
                }
              } catch {
                // The activity text remains available if the thumbnail service fails.
              }
            }
          } catch {
            // Presence is still useful even if game metadata is unavailable.
          }
        }

        const status = presence.userPresenceType === 0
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
          lastLocation: status === "in_game" ? presence.lastLocation ?? null : null,
          gameName,
          gameUrl,
          gameThumbnailUrl,
          playing,
          maxPlayers,
          visits,
          gameDescription,
          creatorName,
          genre,
        }, 200, origin);
      }

      // Generate a Roblox verification code
      if (url.pathname === "/api/roblox/verification/start") {
        if (request.method !== "POST") {
          return json({ error: "Method not allowed." }, 405, origin);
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
              "achievement_definitions?select=id,requirement_type,requirement_value,award_mode,is_active&is_active=eq.true&award_mode=eq.automatic"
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
          requirement_value: Record<string, unknown>;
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

        // Persist 0/1 progress for event-based requirements.
        const eventProgress = definitions
          .filter((achievement) =>
            achievement.requirement_type === "profile_complete" ||
            achievement.requirement_type === "roblox_linked"
          )
          .map((achievement) => ({
            user_id: memberId,
            achievement_id: achievement.id,
            current_value: achievement.requirement_type === "profile_complete"
              ? Number(Boolean(
                  profile?.username?.trim() &&
                  profile?.display_name?.trim()
                ))
              : Number(Boolean(profile?.roblox_user_id)),
            updated_at: new Date().toISOString(),
          }));

        if (eventProgress.length > 0) {
          const progressResponse = await supabaseRequest(
            env,
            "achievement_progress?on_conflict=user_id,achievement_id",
            "POST",
            eventProgress,
            "resolution=merge-duplicates,return=minimal"
          );

          if (!progressResponse.ok) {
            const details = await progressResponse.text();
            return json({
              error: "Could not save profile and Roblox-link progress.",
              details: details.slice(0, 500),
            }, 500, origin);
          }
        }

        let robloxBadgeAwards = 0;
        if (profile?.roblox_user_id) {
          try {
            robloxBadgeAwards = await awardRobloxMilestones(
              env,
              memberId,
              profile.roblox_user_id,
              definitions
                .filter((achievement) => achievement.requirement_type === "roblox_badge_count")
                .map((achievement) => ({
                  id: achievement.id,
                  requirement_value: achievement.requirement_value,
                }))
            );
          } catch (err) {
            const details = err instanceof Error ? err.message : "Unknown milestone check error.";
            return json({
              error: "Could not check Roblox badge-count milestones.",
              details: details.slice(0, 700),
            }, 502, origin);
          }
        }

        if (eligible.length === 0) {
          return json({ success: true, awarded: robloxBadgeAwards }, 200, origin);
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
          awarded: awarded.length + robloxBadgeAwards,
        }, 200, origin);
      }

      // Return secret achievements earned by a member
      if (url.pathname === "/api/achievements/earned-secrets") {
        if (request.method !== "GET") {
          return json({ error: "Method not allowed." }, 405, origin);
        }

        const userId = url.searchParams.get("user_id") || "";

        if (!UUID_REGEX.test(userId)) {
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
          .filter((id) => UUID_REGEX.test(id));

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
      return json(
        { error: "Something went wrong. Please try again." },
        500,
        origin
      );
    }
  },
};
