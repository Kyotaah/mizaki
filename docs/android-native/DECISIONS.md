# Decisions (ADRs)

Status: Proposed unless noted. User approval needed for each.

- **ADR-001 Branch and base.** Branch `native/full-android-app` from `main`. #49 and #50 are unmerged, so their migrations are not live. Options: (a) user merges #49/#50 first, native uses their features; (b) native ships against main and probes for those features. Recommend (a) for notifications, pins, search, mentions, status, timeouts, audit log. Decision needed.
- **ADR-002 applicationId.** Two exist: `com.mizaki.mobile` (merged #48 skeleton) and `com.mizaki.app` (PR #51 WebView). Recommend one stable id: `com.mizaki.app`, and retire `mizaki-mobile` after native parity. Changing id later breaks upgrades. Decision needed.
- **ADR-003 Supabase client.** Own thin REST client (small, auditable, no big dependency) vs supabase-kt (less code, bigger, API churn). Recommend supabase-kt only if its realtime proves reliable in CI-less review; otherwise thin client. Open.
- **ADR-004 PR #51.** Keep open. Reuse Mochy logic and tests by copying into the native module with attribution. Do not close or overwrite it. Its WebView shell stays a legacy build, not extended.
- **ADR-005 Backend migrations.** Additive only, each with RLS, indexes, tests, rollback. Candidates: `blocks`, `push_tokens`, `device_sessions`, group-DM RPC, `client_nonce` on messages, view-once flag, own media review status, user-level rate-limit key. None applied without explicit approval.
- **ADR-006 Preferences sync.** Web keeps preferences in localStorage. Native keeps them in DataStore. Syncing needs a table. Recommend not now.
- **ADR-007 Voice.** Not implemented; labelled unavailable.
- **ADR-008 Push.** FCM with Worker-held credential, pending approval and a delivery test. Until then no claim of push.

## Updates after user approval (2026-12-11)
Approved: #49 and #50 merged first; applicationId `com.mizaki.app`; additive migrations for blocks, push tokens, group DMs and a send-dedupe key; FCM push; voice shown as unavailable.
- **ADR-003 resolved:** thin REST client (OkHttp + kotlinx.serialization JSON tree, no codegen). Testable on the JVM with a fake `Http`.
- **ADR-009 Phase 1 scope:** no Hilt and no Room yet. Manual wiring (`AppContainer`). Room arrives with chat in Phase 3, Hilt only if the graph grows.
- **ADR-010 App ID clash:** PR #51 (WebView, `android/mizaki-app`) also uses `com.mizaki.app`. Two APKs with one id cannot coexist. The native app is the intended successor, so #51 should be closed (user decision) before both are installed on one phone.
- **ADR-011 Email verification:** keep the web `/auth/verify` redirect (already allow-listed). No deep link yet.
