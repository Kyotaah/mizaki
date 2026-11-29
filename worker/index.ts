
      // Check and award basic automatic achievements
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
