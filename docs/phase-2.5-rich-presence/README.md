# MIZAKI Phase 2.5 — Shared Rich Presence

**Status:** Initial shared backend contract drafted on `native/phase-2.5-rich-presence`. This is a distinct milestone between native Phase 2 and Phase 3; it does not replace the Phase 3 servers/chat work.

## Goal

Show what a member is doing across supported games and apps in a consistent activity card on MIZAKI Web and Android. The engine is source-agnostic; individual integrations are adapters that publish activities into the same contract.

The first implementation deliberately separates:
- **Presence engine:** privacy, current activities, expiry, and a shared read/write API.
- **Integrations:** Mochy Media3, Android foreground-app detection, user-entered status, and future game/app SDKs.
- **Presentation:** public profile cards and the Connections/Privacy settings UI on Web and Android.

## Phase 2.5 delivery sequence

1. **Shared contract and backend** — generic activity schema, Worker API, visibility enforcement, expiry, and tests. This PR starts here.
2. **Android source adapter** — opt-in foreground-app signals, a user-managed allow-list, and clear tracking controls. Evaluate Android Usage Access and vendor battery behavior on a physical device before calling it reliable.
3. **Web + native presentation** — activity cards, settings, source labels, connection status, and refresh/reconnect behavior.
4. **Integration adapters** — bridge the existing Mochy playback source into the common model; add supported game/app SDKs one at a time.
5. **Device verification** — test enable/disable, private/friends/everyone visibility, multiple simultaneous sources, expiry, reconnect, and battery behavior on a real Android phone.

## Privacy and truthfulness rules

- Sharing is **off by default**. The default visibility is **Friends**.
- Disabling sharing deletes all current activity rows.
- Visibility is enforced by the Worker for both signed-in and signed-out profile viewers. A failed settings or friendship check returns no activities.
- Activity rows expire after 90 seconds unless refreshed. Stale rows are never returned by the profile endpoint, and the Worker's scheduled job periodically deletes expired rows.
- An activity source key is a namespace, **not proof of an official integration**. This first authenticated API does not mark activities verified. Any future verified game integration needs a source-specific credential/proof path.
- Android detection must be opt-in. It must not read notification contents, use Accessibility as a monitoring workaround, or inspect unrelated app data. Do not claim universal game detection; only apps with an actual supported signal may be shown as connected activity.
- Do not publish passwords, auth tokens, private messages, notification text, or arbitrary user data as activity details.
- App artwork must use a MIZAKI asset key or a reviewed registry entry; this first contract intentionally accepts no remote artwork URL.

## API contract

All routes are same-origin Cloudflare Worker routes. User routes require the signed-in MIZAKI Supabase bearer token.

| Method and route | Purpose |
|---|---|
| `GET /api/presence/settings` | Read the current member's sharing toggle and visibility |
| `PUT /api/presence/settings` | Save `enabled` and `visibility`; turning off clears current activities |
| `PUT /api/presence/activity` | Upsert one activity, keyed by user + source + activity key; only accepted while sharing is enabled |
| `DELETE /api/presence/activity?sourceKey=…&activityKey=…` | Clear one of the member's own activities |
| `GET /api/presence/profile?userId=…` | Read up to eight unexpired activities if the target's visibility permits |

### Activity payload

```json
{
  "sourceKey": "android-usage",
  "activityKey": "foreground",
  "activityType": "game",
  "appId": "com.example.game",
  "appName": "Example Game",
  "details": "In the game",
  "state": "Playing",
  "startedAt": "2026-12-14T00:00:00.000Z"
}
```

The Worker bounds every text field, validates source/type/key values, sets `updatedAt`, and sets `expiresAt` to 90 seconds after receipt. A future `startedAt` is ignored. The API does not accept client-selected expiry or verification flags.

## Backend shape

- `activity_presence_settings`: one opt-in + visibility row per member.
- `activity_presence`: multiple concurrent activity rows per member, source and activity key.
- Both tables are service-role-only; browser and native clients must go through the Worker. This keeps the privacy decision in one place.
- Existing `mochy_presence` and `/api/mochy/*` remain unchanged during the first stage. Mochy will be adapted after the shared engine is established, without losing its separate companion pairing or playback diagnostics.

## Not included in this first stage

No UI claims, Android Usage Access permission, app inventory scanner, game SDK, automatic PC detection, voice, or push notifications are implemented by the shared API PR. These arrive only through tested adapters and explicit user controls.
