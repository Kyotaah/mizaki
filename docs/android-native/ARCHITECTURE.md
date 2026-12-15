# MIZAKI native Android: proposed architecture

## Principles
- Native Kotlin + Jetpack Compose. No WebView as main UI.
- Reuse the existing Supabase project and Cloudflare Worker. The web app is not touched.
- Free tiers only. No `service_role` or Worker secret in the app, ever.
- Backend changes are additive, reviewed, and approved before they ship.

## Stack
| Concern | Choice | Why |
|---|---|---|
| UI | Compose + Material3 base, custom MIZAKI theme (tokens ported from `src/styles/tokens.css`, accent `#b8a2ff`, themes dark/midnight/amoled/light) | Matches web identity |
| Nav | Navigation Compose, type-safe routes | Standard |
| DI | Hilt | Standard, testable |
| Network | Ktor client or OkHttp, kotlinx.serialization | Small, no reflection |
| Supabase | Plain REST (PostgREST, GoTrue, Storage, Realtime websocket) via own thin client, or supabase-kt | See ADR-003 |
| Local store | Room (message cache, offline), DataStore (prefs) | Fast cold start, offline reads |
| Secrets | Android Keystore AES-GCM for the refresh token | Mirrors mizaki-mobile approach |
| Images | Coil with memory cap | 8 GB devices, big feeds |
| Paging | Paging 3 over `(channel_id, id desc)` keyset | Matches the index |
| Background | WorkManager (uploads, retry queue), user-started visible foreground services for Mochy and Android app activity | Battery and explicit controls |
| Tests | JUnit, Turbine, Room in-memory, MockWebServer, Compose UI tests | CI emulator optional |

## Modules (single Gradle app module first, packages by feature; split later only if build time hurts)
`core:{network,auth,database,ui,designsystem,common}`, `feature:{auth,home,servers,chat,dm,friends,profile,roblox,achievements,rozaki,mochy,settings,update}`.

## Data flow
UI (Compose) -> ViewModel (StateFlow) -> Repository -> (Room cache | Supabase REST/Worker). Realtime events write into Room; the UI observes Room. Sends are optimistic with a client temp id and an outbox in WorkManager.

## Messaging reliability
- Keyset pagination, newest first, 50 per page.
- Realtime `postgres_changes` on `messages` / `dm_messages` / reactions filtered per open channel; resubscribe with backoff and refetch the gap on reconnect (web already uses per-channel subscriptions).
- Duplicate-safe sends need a client-generated id. Today there is none, so a retry after a timeout can post twice. Proposal: additive nullable `client_nonce uuid` + unique index. **Needs approval.** Until then the outbox only retries when the failure is provably pre-send.
- Server flood limit is 700 ms. Client queues and spaces sends.

## Auth
Supabase GoTrue password grant. Access token for PostgREST and Worker (`Authorization: Bearer`). Refresh token in Keystore. Worker validates the JWT on every call (no cache), so expect about one extra round trip per Worker call.

## Presence (Phase 2.5)
Mochy is one activity adapter, not the entire presence system. The shared engine exposes one privacy-aware activity model across Web and Android. Current adapters (PR #55, merged): Android foreground-app detection (explicit Usage Access + on-device allow-list), Mochy Media3 listening, manual custom status, and a paired game SDK. Sharing defaults off, audience defaults to accepted Friends, and stale rows expire after 90 seconds. Only the Worker reads/writes the service-role-only activity tables. Paired game tokens are source-scoped and revocable. Android never uses notification scraping or Accessibility as a monitoring workaround. See `docs/phase-2.5-rich-presence/README.md` and `GAME_INTEGRATION.md`.

## Push
Not possible without a delivery path. Proposal: FCM (free) + additive `push_tokens` table + a Worker route that registers tokens and a DB webhook or cron sender. Needs the Worker to hold an FCM credential (a protected Worker secret, never in the APK). Until approved: in-app realtime only while running, plus WorkManager polling of `dm_unread_counts`. Say so honestly in the UI.

## Voice
Out of scope until an RTC design exists (LiveKit free tier or similar must be evaluated separately). Show "Voice is not available yet".

## Release
GitHub Actions builds debug APK per PR. Release signing key only in protected GitHub secrets. Stable `applicationId`. Updater: HTTPS, SHA-256 + signature check, system installer confirmation, no silent installs.

## Roadmap (each phase ends with tests plus a CI debug APK, status recorded in IMPLEMENTATION_GATES.md)
0 Audit and docs (this) -> 1 Foundation: theme, nav, auth, Keystore session, Room, CI -> 2 Profile, friends, blocks*, notifications* -> **2.5 Shared Rich Presence** -> 3 Servers, channels, chat, media (slice 1: Servers tab and text chat, polling) -> 4 DMs (+ group*, view-once*) -> 6 Roblox, achievements, Rozaki, settings -> 7 Release and updates.

Phase 2.5 is a cross-platform milestone between the Phase 2 social foundation and Phase 3 servers/chat. It includes Mochy as one adapter, not as the whole feature.
(* needs backend approval)

## Local verification limits
This sandbox has no Android SDK and no network. Pure-Kotlin logic can be unit-tested here on the JVM. Compose and Android code compile only in CI. No emulator or physical-device testing is possible from here; those statuses stay unclaimed until the user or CI provides evidence.
