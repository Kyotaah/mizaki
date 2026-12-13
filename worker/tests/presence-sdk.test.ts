import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MizakiPresenceClient } from "../../src/lib/mizaki-presence-sdk.ts";

describe("MIZAKI game presence SDK", () => {
  it("exchanges a one-time code without sending a MIZAKI session", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const client = await MizakiPresenceClient.pair({
      baseUrl: "https://mizaki.example",
      code: "abcd2345efgh",
      deviceName: "Example Game",
      fetcher: async (input, init) => {
        requestUrl = String(input);
        requestInit = init;
        return Response.json({ success: true, sourceKey: "game-sdk", accessToken: "x".repeat(43) });
      },
    });
    assert.ok(client);
    assert.equal(client.exportCredentialForSecureStorage(), "x".repeat(43));
    assert.equal(requestUrl, "https://mizaki.example/api/presence/exchange");
    assert.equal(requestInit?.method, "POST");
    assert.equal(new Headers(requestInit?.headers).has("Authorization"), false);
    assert.deepEqual(JSON.parse(String(requestInit?.body)), {
      code: "ABCD2345EFGH",
      deviceName: "Example Game",
    });
  });

  it("publishes only the paired game-sdk source", async () => {
    let requestInit: RequestInit | undefined;
    const client = new MizakiPresenceClient({
      baseUrl: "https://mizaki.example",
      accessToken: "x".repeat(43),
      fetcher: async (_input, init) => {
        requestInit = init;
        return Response.json({ accepted: true, expiresAt: new Date(Date.now() + 90_000).toISOString() });
      },
    });
    await client.publish({
      activityKey: "match",
      activityType: "game",
      appId: "com.example.game",
      appName: "Example Game",
      details: "In a match",
      state: "Playing",
      startedAt: "2026-12-14T00:00:00.000Z",
    });
    assert.equal(requestInit?.method, "PUT");
    assert.equal(new Headers(requestInit?.headers).get("Authorization"), "Bearer " + "x".repeat(43));
    assert.equal(JSON.parse(String(requestInit?.body)).sourceKey, "game-sdk");
  });

  it("clears only a game-sdk activity key", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const client = new MizakiPresenceClient({
      baseUrl: "https://mizaki.example",
      accessToken: "x".repeat(43),
      fetcher: async (input, init) => {
        requestUrl = String(input);
        requestInit = init;
        return Response.json({ success: true, cleared: true });
      },
    });
    await client.clear("current-session");
    const url = new URL(requestUrl);
    assert.equal(url.pathname, "/api/presence/activity");
    assert.equal(url.searchParams.get("sourceKey"), "game-sdk");
    assert.equal(url.searchParams.get("activityKey"), "current-session");
    assert.equal(requestInit?.method, "DELETE");
  });

  it("rejects insecure non-local origins and invalid activity keys", async () => {
    assert.throws(() => new MizakiPresenceClient({
      baseUrl: "http://mizaki.example",
      accessToken: "x".repeat(43),
      fetcher: fetch,
    }), /HTTPS/);
    const client = new MizakiPresenceClient({
      baseUrl: "https://mizaki.example",
      accessToken: "x".repeat(43),
      fetcher: async () => Response.json({ accepted: true }),
    });
    await assert.rejects(
      client.publish({ activityKey: "../invalid", activityType: "game", appName: "Example Game" }),
      /Invalid activity key/,
    );
  });

  it("surfaces opt-out instead of silently claiming an activity was published", async () => {
    const client = new MizakiPresenceClient({
      baseUrl: "https://mizaki.example",
      accessToken: "x".repeat(43),
      fetcher: async () => Response.json({ accepted: false, reason: "sharing_disabled" }),
    });
    await assert.rejects(
      client.publish({ activityKey: "current", activityType: "game", appName: "Example Game" }),
      /turned off/,
    );
  });
});
