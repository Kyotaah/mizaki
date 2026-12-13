# MIZAKI Game / App Rich Presence Integration

This is the connector contract for games and apps that can deliberately integrate with MIZAKI Rich Presence. It does not provide universal game detection. An integration must know the current activity from its own game/app state and publish only that activity.

The repository also includes a small reusable TypeScript client at `src/lib/mizaki-presence-sdk.ts`. It wraps the one-time exchange, publishes only the `game-sdk` source, and clears a connector activity. Its contract tests live in `worker/tests/presence-sdk.test.ts`. The game/app is responsible for storing its returned per-user token safely and scheduling the heartbeat while its real activity is active.

## 1. Member pairing

1. The player signs in to MIZAKI.
2. In **Settings → Connections → MIZAKI Rich Presence**, the player enables global sharing and chooses the audience.
3. The player chooses **Generate code**.
4. The game integration asks the player to enter the one-time code. Do not ask for a MIZAKI password or browser token.

Authenticated request from MIZAKI Web:

```http
POST /api/presence/pairing
Authorization: Bearer <MIZAKI_ACCESS_TOKEN>
Content-Type: application/json

{"sourceKey":"game-sdk"}
```

Response:

```json
{"code":"ABCD2345EFGH","expiresAt":"2026-12-14T00:05:00.000Z","sourceKey":"game-sdk"}
```

The code is one-time and expires after five minutes. The server stores only its SHA-256 hash.

## 2. Exchange the code

The integration exchanges the code once:

```http
POST /api/presence/exchange
Content-Type: application/json

{"code":"ABCD2345EFGH","deviceName":"Example Game"}
```

Response:

```json
{"success":true,"accessToken":"<scoped_connector_token>","sourceKey":"game-sdk"}
```

The returned token is a bearer credential for this member's `game-sdk` source only. With the repository TypeScript client, call `client.exportCredentialForSecureStorage()` after pairing so the host can save it in its private per-user credential store, then construct a new client with that token on later launches. Never include a shared player token in a public executable, shared config, logs, crash report, or source repository. The user can revoke it from MIZAKI Settings. Revoking a game connector also clears current `game-sdk` activities before the credential is deleted.

If the exchange fails, ask the player to generate a new code. Do not retry an expired or already-used code.

## 3. Publish the real current activity

Use the connector token, not the member's MIZAKI session:

```http
PUT /api/presence/activity
Authorization: Bearer <scoped_connector_token>
Content-Type: application/json

{
  "sourceKey":"game-sdk",
  "activityKey":"current-session",
  "activityType":"game",
  "appId":"com.example.game",
  "appName":"Example Game",
  "details":"In the lobby",
  "state":"Waiting for party",
  "startedAt":"2026-12-14T00:00:00.000Z"
}
```

The server ignores client expiry and assigns a 90-second lifetime. Refresh while the player is still in the reported activity (for example every 25–30 seconds). Use the same `activityKey` to update one activity. Use a different key only if the integration genuinely supports multiple simultaneous sessions.

When the player exits the game or opts out, clear its activity:

```http
DELETE /api/presence/activity?sourceKey=game-sdk&activityKey=current-session
Authorization: Bearer <scoped_connector_token>
```

A connector token cannot publish `manual`, `android-usage` or `mochy` activity. A regular signed-in client cannot claim `game-sdk`.

## 4. Activity fields

- `activityType`: `game`, `app`, `music`, or `custom`.
- `appId`: stable package/application/experience identifier; do not put secrets here.
- `appName`: short, player-visible application name (maximum 100 chars).
- `details`: short activity detail (maximum 180 chars).
- `state`: short state/party detail (maximum 120 chars).
- `startedAt`: ISO timestamp; future or invalid timestamps are replaced by the server's current time.

Do not send chat text, private messages, auth tokens, account identifiers from another platform, notification text, or other personal data. The initial contract accepts no arbitrary remote artwork URL.

## 5. Sample JavaScript helper

```ts
const API = "https://mizaki.mizaki.workers.dev";

export async function pairGameIntegration(code: string, deviceName: string) {
  const response = await fetch(`${API}/api/presence/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, deviceName }),
  });
  const result = await response.json();
  if (!response.ok || !result.accessToken) {
    throw new Error(result.error || "MIZAKI pairing failed.");
  }
  return result.accessToken as string;
}

export async function publishGameActivity(
  connectorToken: string,
  activity: {
    activityKey: string;
    appId: string;
    appName: string;
    details: string;
    state?: string;
    startedAt: string;
  },
) {
  const response = await fetch(`${API}/api/presence/activity`, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${connectorToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sourceKey: "game-sdk",
      activityType: "game",
      ...activity,
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Activity update failed.");
  return result;
}

export async function clearGameActivity(connectorToken: string, activityKey: string) {
  const url = new URL(`${API}/api/presence/activity`);
  url.searchParams.set("sourceKey", "game-sdk");
  url.searchParams.set("activityKey", activityKey);
  const response = await fetch(url, {
    method: "DELETE",
    headers: { "Authorization": `Bearer ${connectorToken}` },
  });
  if (!response.ok) throw new Error("Could not clear the current game activity.");
}
```

The game should call `publishGameActivity` when its own state changes and heartbeat while that session remains active. Stop heartbeats and clear the row when the game/session ends. The 90-second expiry is a safety net, not a replacement for clean exit updates.
