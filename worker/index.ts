
interface Env {
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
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
      "Cache-Control": "public, max-age=60",
      "Access-Control-Allow-Origin": origin,
    },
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
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      });
    }

    if (url.pathname === "/api/roblox/user") {
      if (request.method !== "GET") {
        return json({ error: "Method not allowed." }, 405, origin);
      }

      const username = url.searchParams.get("username")?.trim();

      if (
        !username ||
        username.length < 3 ||
        username.length > 20 ||
        !/^[a-zA-Z0-9_]+$/.test(username)
      ) {
        return json({ error: "Enter a valid Roblox username." }, 400, origin);
      }

      try {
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

        if (!lookup.ok) {
          return json({ error: "Roblox user lookup failed." }, 502, origin);
        }

        const lookupData = await lookup.json() as {
          data?: RobloxUser[];
        };

        const user = lookupData.data?.[0];

        if (!user) {
          return json({ error: "Roblox user not found." }, 404, origin);
        }

        const [profileResponse, avatarResponse] = await Promise.all([
          fetch(`https://users.roblox.com/v1/users/${user.id}`),
          fetch(
            `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${user.id}&size=420x420&format=Png&isCircular=false`
          ),
        ]);

        if (!profileResponse.ok) {
          return json({ error: "Could not load Roblox profile." }, 502, origin);
        }

        const profile = await profileResponse.json() as {
          description?: string;
          created?: string;
          isBanned?: boolean;
          hasVerifiedBadge?: boolean;
        };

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
          description: profile.description ?? "",
          avatarUrl,
          created: profile.created ?? null,
          isBanned: profile.isBanned ?? false,
          hasVerifiedBadge: profile.hasVerifiedBadge ?? false,
          profileUrl: `https://www.roblox.com/users/${user.id}/profile`,
        }, 200, origin);
      } catch {
        return json({ error: "Unable to connect to Roblox right now." }, 500, origin);
      }
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ error: "API endpoint not found." }, 404, origin);
    }

    return env.ASSETS.fetch(request);
  },
};
