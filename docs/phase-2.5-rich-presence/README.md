# MIZAKI Phase 2.5 — Shared Rich Presence

**Status:** Implemented in draft PR #55 on `native/phase-2.5-rich-presence`. It is the cross-platform milestone between Phase 2 and Phase 3; it does not replace Phase 3 servers/chat. The PR is not merged or deployed, the SQL migration has not been applied to production, and Android physical-device testing is still required.

## Goal

Show what a member is doing across supported games and apps in one consistent activity feed on MIZAKI Web and Android. Mochy Music is one adapter, not the whole feature.

### Included in this PR

- Shared activity schema/API with multiple concurrent sources and 90-second server-controlled expiry.
- Global sharing switch, default **off**, with **Friends** as the default audience.
- Everyone / Friends / Nobody visibility checked in the Worker before profile activity is returned.
- Turning sharing off clears shared activities and the legacy Mochy activity row when the older Mochy tables are installed.
- One-time, five-minute game integration pairing codes; token hashes are stored, the resulting game token is scoped to `game-sdk`, and it can be revoked from Settings.
- Android opt-in foreground-app detection using Usage Access, a device-local app allow-list, an ongoing notification with Stop, and no notification or Accessibility scraping.
- Web Connections settings and public profile activity cards.
- Native Android Rich Presence settings and profile activity list.
- Mochy Music remains on its existing Media3 bridge and rich music card, and its playback also feeds the shared activity stream.
- Worker tests for authentication, source restrictions, pairing, token hashing/revocation, expiry, visibility and opt-out; Android reducer tests.

## Architecture

- **Presence engine:** global settings, current activities, visibility, expiry, and the Worker read/write API.
- **Adapters:** Android foreground app detection, Mochy Media3, user-entered status, and paired game SDK connectors.
- **Presentation:** Web Connections + public profiles, and Native Android Settings + Profile.
- **Source labels are not verification:** an activity source identifies the adapter namespace. It does not claim that a game publisher officially verified the activity.

## Privacy rules

- Sharing is off by default. A user must enable it deliberately.
- Default audience is accepted MIZAKI Friends. Everyone and Nobody are explicit choices.
- Only the Worker uses service-role access to the activity tables. Browser and native clients do not query those tables directly.
- The profile endpoint fails closed if the settings or friendship check fails.
- The server assigns `updatedAt` and `expiresAt`; clients cannot extend an activity by choosing an expiry time.
- Activities are refreshed by active adapters and expire after 90 seconds. The scheduled Worker job deletes expired rows.
- Disabling global sharing clears the shared stream and disables/clears the legacy Mochy presence when that optional table exists.
- The selected Android package allow-list stays on-device. Only the selected app's package identifier and displayed label are sent while it is actually foregrounded.
- Android does not read notifications, private messages, accessibility trees, browser content or unrelated app data.
- Game SDK credentials are one-time-paired, hash-stored, scoped to the game integration source and revocable. Do not embed a player's connector token in a public game build or commit it to source control.
- No arbitrary remote artwork URL is accepted in this initial activity contract.

## Worker API

All URLs are same-origin under the MIZAKI Worker. `user routes` use the signed-in MIZAKI bearer token; `game-sdk write routes` use the separately paired device token.

| Method and route | Who | Purpose |
|---|---|---|
| `GET /api/presence/settings` | Signed-in member | Read global sharing settings and linked game integrations |
| `PUT /api/presence/settings` | Signed-in member | Save `enabled` + `visibility`; disabling clears all activity |
| `PUT /api/presence/activity` | Signed-in member or paired game SDK | Upsert a source activity while global sharing is enabled |
| `DELETE /api/presence/activity?sourceKey=…&activityKey=…` | Signed-in member or paired game SDK | Clear one of the member's own activities |
| `GET /api/presence/profile?userId=…` | Profile viewer | Read up to eight current activities when the target's visibility permits |
| `POST /api/presence/pairing` | Signed-in member | Create a one-time game SDK pairing code |
| `POST /api/presence/exchange` | Game integration holding the pairing code | Exchange it once for a source-scoped connector token |
| `DELETE /api/presence/devices?id=…` | Signed-in member | Revoke a linked game SDK token |

The exchange endpoint is intentionally unauthenticated because the game integration does not have the member's MIZAKI session. The short-lived one-time code is its proof. Pairing and exchange have dedicated rate limits.

### Activity payload

```json
{
  "sourceKey": "android-usage",
  "activityKey": "foreground",
  "activityType": "game",
  "appId": "com.example.game",
  "appName": "Example Game",
  "details": "Playing on Android",
  "state": "Playing",
  "startedAt": "2026-12-14T00:00:00.000Z"
}
```

Allowed source values are `manual`, `android-usage`, `mochy`, and `game-sdk`. Ordinary MIZAKI clients can publish only `manual` and `android-usage`; the Mochy source is server-adapter only; paired connector tokens can publish only `game-sdk`. Allowed activity types are `game`, `app`, `music`, and `custom`.

## Android foreground detection

1. The member turns on global sharing.
2. They choose launcher-visible apps and games from the device-local allow-list.
3. They open Android's Usage Access settings and grant MIZAKI permission themselves.
4. They start detection in MIZAKI. Android displays an ongoing notification with a Stop action.
5. While an allow-listed app is in the foreground, MIZAKI publishes its package identifier and displayed label every 20 seconds. The server expires stale activity automatically.
6. Stop, permission revocation, sign-out, or global sharing being turned off clears the currently published Android activity.

This reports the foreground app, not the actual game mode, server, match or in-game action. Android's application category may identify an app as a game, but it is not a reliable publisher verification mechanism. Games that do not provide a dedicated integration can only appear as the foreground app name. There is no universal detection for PC games or apps.

## Mochy

The separate Mochy Bridge still reads Mochy's exported Media3 playback session and sends track metadata to the existing `/api/mochy/*` routes. The Worker mirrors it to `activity_presence` as `sourceKey=mochy`. The existing richer Mochy Web card (artwork, progress and lyrics) remains intact. The global master audience and opt-out are synchronized across both the shared activity list and legacy Mochy card.

## Game integration contract

See [GAME_INTEGRATION.md](./GAME_INTEGRATION.md) for the pairing and publish example. An adapter must have its own real activity signal and must not claim to detect apps it cannot observe. The connector token only authorizes the `game-sdk` source for the member who paired it.

## Setup and verification

1. Review `supabase/migrations/20261214100000_activity_presence.sql`.
2. Apply that migration in the Supabase SQL Editor (see step 1q in `SETUP.md`) before deploying the Worker API.
3. Existing Mochy installations must already have their Mochy migration from SETUP step 1l and its grants from step 1m. If Mochy is not installed, the shared activity engine can operate without those optional tables.
4. Deploy the Worker and website together from the PR after approval and merge.
5. Install a CI APK and test Android Usage Access, app allow-list, ongoing notification Stop, profile refresh, global opt-out and permission revocation on a physical phone.
6. Test a paired game connector through code exchange, heartbeat, clear and revoke.

CI is not a substitute for the physical-device checks. No Android emulator or real phone verification is claimed in this PR.

## Explicitly not claimed

- Universal game/app detection.
- Automatic PC game detection or a desktop companion.
- Official publisher verification for arbitrary game/app names.
- Voice channels, push notifications, or game matchmaking.
- Device-level behavior already tested on a physical phone.
