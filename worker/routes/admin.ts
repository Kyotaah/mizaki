import type { Env } from "../types.ts";
import { json, jsonError, methodNotAllowed, readJson } from "../lib/http.ts";
import { requireAdmin, supabaseRequest } from "../lib/supabase.ts";
import { UUID_REGEX, sanitizeSearchTerm, validAchievementInput } from "../lib/validation.ts";

/** Builds the PostgREST query used by the admin member search. */
export function memberSearchPath(term: string): string {
  const params = new URLSearchParams();
  params.set("select", "id,username,display_name,avatar_url");
  // The whole filter is one value: or=(a.ilike.*x*,b.ilike.*x*). URLSearchParams encodes it
  // correctly (the previous version encoded the "or=" key into the value, so no filter applied).
  params.set("or", `(username.ilike.*${term}*,display_name.ilike.*${term}*)`);
  params.set("limit", "20");
  params.set("order", "username.asc");
  return `profiles?${params.toString()}`;
}

export async function handleAdmin(request: Request, env: Env, url: URL): Promise<Response | null> {
  const { pathname } = url;

  if (!pathname.startsWith("/api/admin/")) return null;

  // Check Owner/Admin permissions
  if (pathname === "/api/admin/me") {
    if (request.method !== "GET") return methodNotAllowed();

    const admin = await requireAdmin(request, env);
    if (!admin.ok) return json({ error: admin.error, authorized: false }, admin.status);

    return json({ authorized: true, role: admin.role });
  }

  // Achievement Studio: list and create achievements
  if (pathname === "/api/admin/achievements") {
    const admin = await requireAdmin(request, env);
    if (!admin.ok) return jsonError(admin.error, admin.status);

    if (request.method === "GET") {
      const response = await supabaseRequest(
        env,
        "achievement_definitions?select=*&order=sort_order.asc,created_at.desc"
      );

      if (!response.ok) return jsonError("Could not load achievements.", 500);

      return json({ success: true, achievements: await response.json() });
    }

    if (request.method === "POST") {
      const validation = validAchievementInput(await readJson(request));

      if (validation.error || !validation.data) {
        return jsonError(validation.error || "Invalid achievement data.", 400);
      }

      const response = await supabaseRequest(
        env,
        "achievement_definitions",
        "POST",
        { ...validation.data, created_by: admin.memberId, updated_at: new Date().toISOString() },
        "return=representation"
      );

      if (!response.ok) {
        const details = await response.text();

        if (response.status === 409) return jsonError("That achievement slug already exists.", 409);

        console.error("[admin] create achievement failed:", response.status, details.slice(0, 300));
        return jsonError("Could not create achievement.", 500);
      }

      const created = await response.json();
      return json({ success: true, achievement: Array.isArray(created) ? created[0] : created }, 201);
    }

    return methodNotAllowed();
  }

  // Achievement Studio: edit or archive one achievement
  const achievementMatch = pathname.match(/^\/api\/admin\/achievements\/([0-9a-f-]{36})$/i);

  if (achievementMatch) {
    const admin = await requireAdmin(request, env);
    if (!admin.ok) return jsonError(admin.error, admin.status);

    const achievementId = achievementMatch[1];

    if (!UUID_REGEX.test(achievementId)) return jsonError("Invalid achievement ID.", 400);

    if (request.method === "PATCH") {
      const validation = validAchievementInput(await readJson(request), true);

      if (validation.error || !validation.data || Object.keys(validation.data).length === 0) {
        return jsonError(validation.error || "No changes provided.", 400);
      }

      const response = await supabaseRequest(
        env,
        `achievement_definitions?id=eq.${encodeURIComponent(achievementId)}`,
        "PATCH",
        { ...validation.data, updated_at: new Date().toISOString() },
        "return=representation"
      );

      if (!response.ok) {
        const details = await response.text();
        console.error("[admin] update achievement failed:", response.status, details.slice(0, 300));
        return jsonError("Could not update achievement.", 500);
      }

      const updated = (await response.json()) as unknown[];
      if (updated.length === 0) return jsonError("Achievement not found.", 404);

      return json({ success: true, achievement: updated[0] });
    }

    // Archive instead of deleting, so earned-achievement history is preserved.
    if (request.method === "DELETE") {
      const response = await supabaseRequest(
        env,
        `achievement_definitions?id=eq.${encodeURIComponent(achievementId)}`,
        "PATCH",
        { is_active: false, updated_at: new Date().toISOString() },
        "return=representation"
      );

      if (!response.ok) return jsonError("Could not archive achievement.", 500);

      const archived = (await response.json()) as unknown[];
      if (archived.length === 0) return jsonError("Achievement not found.", 404);

      return json({
        success: true,
        message: "Achievement archived. Existing earned records were preserved.",
      });
    }

    return methodNotAllowed();
  }

  // Search MIZAKI members
  if (pathname === "/api/admin/members") {
    if (request.method !== "GET") return methodNotAllowed();

    const admin = await requireAdmin(request, env);
    if (!admin.ok) return jsonError(admin.error, admin.status);

    const raw = (url.searchParams.get("q") || "").trim();

    if (raw.length < 2 || raw.length > 40) {
      return jsonError("Search must be between 2 and 40 characters.", 400);
    }

    const term = sanitizeSearchTerm(raw);

    if (term.length < 1) return json({ success: true, members: [] });

    const response = await supabaseRequest(env, memberSearchPath(term));

    if (!response.ok) {
      console.error("[admin] member search failed:", response.status);
      return jsonError("Could not search members.", 500);
    }

    return json({ success: true, members: await response.json() });
  }

  // Manually award or revoke an achievement
  if (pathname === "/api/admin/awards") {
    const admin = await requireAdmin(request, env);
    if (!admin.ok) return jsonError(admin.error, admin.status);

    if (request.method !== "POST" && request.method !== "DELETE") return methodNotAllowed();

    const body = (await readJson(request)) as { user_id?: unknown; achievement_id?: unknown } | null;

    if (
      !body ||
      typeof body.user_id !== "string" ||
      !UUID_REGEX.test(body.user_id) ||
      typeof body.achievement_id !== "string" ||
      !UUID_REGEX.test(body.achievement_id)
    ) {
      return jsonError("Valid member and achievement IDs are required.", 400);
    }

    const userId = body.user_id;
    const achievementId = body.achievement_id;

    if (request.method === "POST") {
      const definitionResponse = await supabaseRequest(
        env,
        `achievement_definitions?select=id,is_active&id=eq.${encodeURIComponent(achievementId)}&limit=1`
      );

      if (!definitionResponse.ok) return jsonError("Could not verify achievement.", 500);

      const definitions = (await definitionResponse.json()) as { id: string; is_active: boolean }[];

      if (!definitions[0] || !definitions[0].is_active) {
        return jsonError("Achievement not found or is archived.", 404);
      }

      const response = await supabaseRequest(
        env,
        "user_achievements?on_conflict=user_id,achievement_id",
        "POST",
        {
          user_id: userId,
          achievement_id: achievementId,
          metadata: { awarded_by: admin.memberId, award_source: "admin" },
        },
        "resolution=ignore-duplicates,return=representation"
      );

      if (!response.ok) return jsonError("Could not award achievement.", 500);

      const awarded = (await response.json()) as unknown[];

      return json({
        success: true,
        alreadyAwarded: awarded.length === 0,
        message:
          awarded.length > 0
            ? "Achievement awarded successfully."
            : "This member already has this achievement.",
      });
    }

    const response = await supabaseRequest(
      env,
      `user_achievements?user_id=eq.${encodeURIComponent(userId)}&achievement_id=eq.${encodeURIComponent(achievementId)}`,
      "DELETE",
      undefined,
      "return=representation"
    );

    if (!response.ok) return jsonError("Could not revoke achievement.", 500);

    const removed = (await response.json()) as unknown[];

    return json({
      success: true,
      revoked: removed.length > 0,
      message:
        removed.length > 0
          ? "Achievement revoked successfully."
          : "This member did not have that achievement.",
    });
  }

  // Unknown /api/admin/* paths fall through to the generic 404.
  return null;
}
