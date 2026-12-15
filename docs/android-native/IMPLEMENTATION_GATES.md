# MIZAKI Native Android — Implementation Gates & Acceptance Checklist

Use this alongside `CLAUDE_MASTER_PROMPT.md`. Claude should update this checklist as work is completed. A checked item must have evidence (test, code path, CI run, or device test), not just a screen.

## Gate 0 — Audit and baseline

- [ ] Confirm default branch and all relevant open PRs/branches.
- [ ] Inspect PR #51, especially its secure bridge replacement and Mochy code.
- [ ] Inventory Android project, package/application ID, signing setup, and Gradle toolchain.
- [ ] Inventory React routes and existing feature behavior.
- [ ] Inventory Supabase schema, migrations, RLS, storage policies, triggers, and grants.
- [ ] Inventory Worker routes, request/response shapes, auth requirements, and tests.
- [ ] Map every web feature to native parity status and backend support.
- [ ] Write architecture, threat model, decision records, and known limitations.
- [ ] Identify backend changes and backward-compatibility risks before migrations.

**Exit evidence:** Audit documents and feature parity matrix in the PR.

## Gate 1 — Native foundation

- [ ] Native Compose app launches without WebView as the main UI.
- [ ] Design tokens, typography, icon system, and theme engine exist.
- [ ] Adaptive navigation works on compact and expanded layouts.
- [ ] Authentication and verification work with existing accounts.
- [ ] Session refresh, expiry, sign-out, and account switching are safe.
- [ ] Repositories and ViewModels separate UI from networking.
- [ ] Loading/empty/error/offline/retry patterns are reusable.
- [ ] Insets, keyboard, back navigation, font scaling, and TalkBack basics work.
- [ ] Secure credentials use Android Keystore as appropriate.
- [ ] CI builds debug APK and runs tests.

**Exit evidence:** Installable APK, auth walkthrough, automated tests, and no website regressions.

## Gate 2 — Profiles and social graph

- [ ] Avatar/banner viewing and upload use existing storage rules.
- [ ] Display name, username, bio, and status validation match backend.
- [ ] Privacy controls match server behavior.
- [ ] Friend search/request/accept/reject/cancel/remove/block work.
- [ ] Presence is privacy-aware and does not poll excessively.
- [ ] Profiles show real Roblox/achievement/activity data only when authorized.
- [ ] Media loading has placeholders, caching, error, and retry states.

**Exit evidence:** Tests for account ownership, RLS/authorization, pagination, and media failure.

## Gate 3 — Servers and moderation

- [ ] Discovery, join/leave, create, and invites work against real APIs.
- [ ] Server/channel navigation and member list work.
- [ ] Roles, channel permissions, and hierarchy are represented correctly.
- [ ] Moderation actions are enforced server-side.
- [ ] Private channels and private metadata do not leak through search or realtime.
- [ ] Audit history is recorded where required.
- [ ] Unsupported voice features are not presented as functional.

**Exit evidence:** Positive and negative authorization tests for member/moderator/admin/owner cases.

## Gate 4 — Direct messages

- [ ] Message timeline has no conventional speech bubbles.
- [ ] Consecutive messages group correctly.
- [ ] Realtime, typing, reactions, replies, edits, deletes, and pins work where supported.
- [ ] Cursor pagination has stable ordering and no duplicate messages.
- [ ] Attachments validate type/size on client and server.
- [ ] Upload/send progress, retry, cancel, and failure states are honest.
- [ ] Optimistic messages reconcile without duplicate sends.
- [ ] Offline queue contains only safe, idempotent actions.
- [ ] Hold-to-view is restricted to explicitly designated media.
- [ ] View-once/expiry is server enforced and multi-device behavior documented.
- [ ] Screenshot limitations are honestly explained.
- [ ] Accessibility alternative exists for hold-to-view.

**Exit evidence:** Compose tests, repository tests, realtime reconnect/deduplication tests, and media policy tests.

## Gate 2.5 — Shared Rich Presence (cross-platform)

- [ ] Apply the additive shared activity migration only after review; keep the activity tables inaccessible to anon/authenticated direct clients.
- [ ] Global sharing defaults off; default audience is accepted Friends.
- [ ] Everyone/Friends/Nobody visibility is enforced by the Worker for signed-in and signed-out profile viewers; authorization failures fail closed.
- [ ] Disabling sharing clears shared rows and synchronizes the optional legacy Mochy row/settings.
- [ ] Multiple source/activity rows per member coexist; server assigns 90-second expiry and scheduled cleanup removes stale rows.
- [ ] Android app allow-list remains local; Usage Access is an explicit Android Settings grant.
- [ ] Android monitor reads foreground/background app events only; no notification, message, accessibility or unrelated app content is read.
- [ ] Android monitor has an ongoing notification with a Stop action, checks the global sharing switch, and clears on stop, sign-out or lost permission.
- [ ] Game SDK pairing is one-time and expires; token hashes only are stored; device tokens are scoped to game-sdk and revocable.
- [ ] Mochy playback mirrors into shared activity without breaking the existing detailed music card.
- [ ] Web Connections settings, custom status, connector pairing/revocation, and public activity cards use the Worker API.
- [ ] Native Settings exposes sharing, audience, app selection, Usage Access, monitoring controls, custom status, Mochy controls and connector revocation.
- [ ] Native Profile reads shared activity using the Worker API and respects visibility.
- [ ] Worker tests cover sharing defaults, visibility, source restrictions, expiry, pairing, token hashing/revocation, and Mochy sync.
- [ ] Android reducer tests cover foreground/background/app allow-list and screen-off transitions.
- [ ] Game integration documentation shows pair, exchange, publish heartbeat, clear, and revoke.

**Exit evidence:** Type-check, Worker test suite, production Web build, Android unit tests and debug APK, then a physical-device test covering permission grant/denial/revocation, app switching, Stop, screen lock, battery restrictions, global opt-out from another client, Mochy playback, game connector refresh/clear/revoke, and profile privacy. CI alone does not close the physical-device part of this gate.

## Gate 6 — Roblox, achievements, settings

- [ ] Roblox linking and verification preserve current server-side proof.
- [ ] Roblox badge count/showcase handles rate limits and unavailable accounts.
- [ ] Achievements/progress come from trusted backend results.
- [ ] Secret/Mythical tiers follow existing visibility/award rules.
- [ ] Theme, accent, motion, haptics, text, notifications, and privacy settings persist.
- [ ] Settings screens contain no dead controls.
- [ ] Account security and session revocation work where backend supports them.

**Exit evidence:** Authorization tests, persistence tests, and setting-by-setting manual checklist.

## Gate 7 — Release and update

- [ ] Stable application ID and versioning documented.
- [ ] Debug APK is produced on PR.
- [ ] Production signing keys stay out of Git and PR jobs.
- [ ] Release workflow restricted to trusted tags/maintainers.
- [ ] Release APK uses stable signing identity, not debug signing.
- [ ] Update metadata is trusted and HTTPS-only.
- [ ] Download integrity hash and package/signature/version checks exist.
- [ ] Android installer confirmation and failure recovery are clear.
- [ ] Upgrade from previous signed build is tested.
- [ ] Release notes/changelog and install instructions are included.

**Exit evidence:** Successful protected release workflow and upgrade test; no claims of silent installation.

## Required device QA matrix

| Scenario | Result | Notes / device / build |
|---|---|---|
| Minimum supported Android version | Not tested | |
| Current Android version | Not tested | |
| Compact phone layout | Not tested | |
| Larger screen layout | Not tested | |
| Light / dark / AMOLED themes | Not tested | |
| Font scaling / TalkBack | Not tested | |
| Gesture / 3-button navigation | Not tested | |
| Keyboard + display cutout/insets | Not tested | |
| Slow network / offline / reconnect | Not tested | |
| Session expiry / account switch | Not tested | |
| Permission granted / denied / revoked | Not tested | |
| DM realtime / pagination / retries | Not tested | |
| Attachment failure / cancel | Not tested | |
| View-once interruptions / expiry | Not tested | |
| Mochy play / pause / seek / stop | Not tested | |
| Mochy with screen locked | Not tested | |
| Mochy disconnected / token revoked | Not tested | |
| Usage Access granted / denied / revoked | Not tested | |
| Selected foreground app / background transition | Not tested | |
| Screen lock / screen off / unlock | Not tested | |
| Ongoing activity notification Stop action | Not tested | |
| Vendor battery restriction / process recreation | Not tested | |
| Global sharing turned off from Web while monitor runs | Not tested | |
| Paired game connector heartbeat / clear / revoke | Not tested | |
| Everyone / Friends / Nobody profile activity visibility | Not tested | |
| APK upgrade with same signing key | Not tested | |

## Definition of status labels

- **Implemented:** Functional end-to-end code path exists.
- **Unit-tested:** Core logic tests pass.
- **Integration-tested:** Interacting components/backend contracts tested.
- **Emulator-tested:** Tested on a stated Android emulator/API level.
- **Physical-device-tested:** Tested on a real device with model, Android version, app build, and steps recorded.
- **Blocked:** Dependency or platform limitation documented, with a safe fallback.

Never promote a feature to a stronger status without evidence.

---
## Status log (maintained by Claude)

### Gate 0 — Audit and baseline: documents written, awaiting user approval
Evidence: `FEATURE_PARITY.md`, `ARCHITECTURE.md`, `SECURITY_THREAT_MODEL.md`, `DECISIONS.md`, `KNOWN_LIMITATIONS.md` in this folder. Audit read all 22 migrations, all Worker routes, web routes/auth/settings/realtime, `mizaki-mobile`, and the PR #51 commit list. Not read line by line: PR #51's six later commits by the user, and `mizaki-mobile` Kotlin sources. Gate 0 is not closed until the user approves the decisions in `DECISIONS.md`.
Gates 1–7: not started. No native feature has any test status.

### Gate 1 — Foundation: in progress (2026-12-11)
Implemented, not yet device-tested: Compose theme from web tokens, nav shell, sign in/up/resend, Keystore session, refresh, profile read, settings, CI workflow.
Unit-tested (JVM, run locally, 23 tests pass): Validators, Backoff, Session, AuthErrorMapper, AuthApi (fake transport), AuthRepository (refresh, offline, rejected token, sign-out). Android-only code (Compose, Keystore store, OkHttp transport) compiles only in CI.
Emulator-tested: no. Physical-device-tested: no. Installable APK: pending CI run.

### Gate 1.5 — Design refinement: implemented, compiled and unit-tested in CI, NOT device-verified (2026-12-13)
Request: make the Android app and the website feel like one MIZAKI product (colors, type, gradients, glass, profile, achievements, avatar decorations, themes, responsive layouts).
Evidence:
- CI `MIZAKI Native Android` on commit `c563a45`: compile, 106 JVM unit tests, debug APK all green. Artifact `mizaki-native-debug` (about 10.9 MB) and `mizaki-native-test-reports`.
- Parity is enforced by tests that read the website's own files (`src/styles/tokens.css`, `src/lib/profile.ts`, `src/lib/rozaki.ts`, `src/components/Glyph.tsx`, `src/styles/decorations.css`) and compare them with the Kotlin: 4 themes x all color tokens, 5 accents, radii and durations, layout breakpoints, rarity colors, achievement glyph paths, profile appearance defaults, the decoration list and the animation keyframes. Not covered by a test: a redrawn existing decoration (same id) is only picked up when the generator is re-run. Changing one token on one side fails the build (checked by mutating the dark background by one value: 2 tests failed).
- Decoration artwork is not redrawn by hand. `tools/gen-decorations.mjs` renders the web's React art to SVG and parses its CSS keyframes into `assets/decorations/decorations.json` (93 decorations). A pure Kotlin engine (SVG parser, paint, transforms, CSS-style animation timing) is unit-tested; the Compose renderer draws it.
- Tests that failed on the way and why: CI found a real bug (`List.removeLast` resolves to a Java 21 method under compileSdk 35 and would crash on Android before 15). Fixed, with `NewerJavaApiGuardTest` so it cannot return.
Not verified, said plainly:
- No emulator or physical device was available. Nobody has looked at the Android screens next to the web. "Unmistakably the same product" is **not** proven. It needs you to install the CI APK and compare.
- Glass blur (real backdrop blur) uses `RenderEffect`, API 31 and up. Below that, and when "Glass effects" is off, the app draws a translucent fallback. Unseen on a device.
- Decoration glow uses a blur mask, API 28 and up. Below that, glowing nodes are skipped.
- Live sign-in with the new `sb_publishable_` key was never run. The repo secret `MIZAKI_SUPABASE_ANON_KEY` could not be confirmed from here.
Status: Implemented, Unit-tested (JVM), CI-compiled. Emulator-tested: no. Physical-device-tested: no.

### Gate 2 — Profile editing, friends, notification inbox: implemented, compiled and unit-tested in CI, NOT device-verified (2026-12-14)
Branch `native/phase-2`, PR #53 (stacked on #52). No database changes: everything uses tables and functions already on `main`.
Built:
- Edit profile: display name, bio, accent and custom colors (hue, saturation, brightness, the website's 12 presets, hex), effect, layout, corner shape, live preview. Saves only the columns that changed (`display_name`, `bio`, `profile_appearance`) through PostgREST.
- Username change through the Worker (`POST /api/profile/username`), password checked by the server. The password is held in memory only until the request ends, never saved to instance state, never logged, and never copied into an error message.
- Avatar and banner upload through the Worker (`POST /api/profile/media`, multipart). The Worker checks authentication, MIME type, size (5 MB and 10 MB), and file signature, uploads to the public bucket, then updates the profile URL before returning success. Remove sets the column to null, as the database allows.
- Friends: search by username prefix, send, accept, decline, cancel, remove. Same queries as `src/lib/friends.ts`.
- Notification inbox: mentions and replies from the existing `notifications` table, mark all read. A missing table or function means "nothing yet", like the website.
- Red count dots on the Friends and Home tabs (count badges in the sidebar), refreshed every 90 seconds while the app is open and when it returns to the foreground.
Evidence:
- CI `MIZAKI Native Android` on `d4f5abc`: compile, unit tests and debug APK all green (artifact about 11.1 MB). I could not download the test report from here, so I cannot quote the exact total. The Gradle step passed, and locally I ran 58 new tests green: the write paths, multipart, profile and media rules, friends, notifications, HSL color port against values produced by the website's own code, and the edit-form rules.
- Injected a bug into a copy of `updateProfile` (adding `username` to the saved columns): the test for it failed, as it should.
Not verified, said plainly:
- No emulator or phone. The screens, the image picker, the keyboard behavior and the tab badges have never been seen running.
- No live call to Supabase or the Worker from here: the request shapes are tested against fakes, copied from the website's code. First real use may show a difference.
- Bio uses a multi-line field and a Material slider styled to match; neither was seen on a device.
Not built (needs your approval first): blocking. Draft migration, rollback and 37 SQL checks are in `docs/android-native/proposed-migrations/`. Push notifications are still Phase 7.
Status: Implemented, Unit-tested (JVM), CI-compiled. Emulator-tested: no. Physical-device-tested: no.



### Phase 2.5 — Shared Rich Presence: merged in PR #55 (2026-12-14)
Branch: `native/phase-2.5-rich-presence`. One PR contains the shared schema/API, Web controls and profile cards, native controls/profile feed, Android foreground app adapter, Mochy adapter bridge, paired game SDK credentials, tests and documentation.

Implemented in the PR:
- Worker routes: `/api/presence/settings`, `activity`, `profile`, `pairing`, `exchange`, and `devices`; source-scoped game SDK credentials; Everyone/Friends/Nobody filtering; 90-second expiry and scheduled cleanup.
- Additive SQL migration: shared settings/activity and hashed game connector pairings/devices. Not applied to production.
- Web Connections settings + public profile activity cards; existing detailed Mochy card remains.
- Native Settings + Profile activity feed, on-device selected-app list, Usage Access prompt, ongoing Stop notification, custom activity, Mochy controls and connector revocation.
- Mochy Worker writes are mirrored to shared presence; global opt-out disables and clears the legacy presence if the optional Mochy tables are installed.
- CI tests cover Worker API behavior and a pure Kotlin foreground-event reducer. CI/device status is recorded against the latest PR head, not assumed from a previous revision.

Not yet proven:
- No physical Android device test. UsageStatsManager event order, XOS/Android 16 background behavior, battery management and foreground-service notification behavior still need hands-on QA.
- No game publisher has integrated the SDK. The contract is available, but a paired token alone does not verify publisher identity or actual game state.
- No production migration or Worker deployment until PR review/approval and merge.

### Post-merge review of #52 to #55 (2026-12-14): two bugs fixed, not device-verified
Done after you merged #52, #53, #54 and #55. Branch `native/post-merge-fixes`.
Found and fixed:
1. **Avatar and banner upload would be refused by Storage.** The Worker change merged in #53 uploads to the `profile-media` bucket carrying the member's own login. Migration `20261208180000` dropped the members' insert policy on that bucket and no later migration restores it, so Storage should answer 403 and the Worker returns "Could not upload this image". Fix: the Worker uploads and cleans up with its service credential (it has already authenticated the member and fixed the path to their own folder); the member's token is never forwarded. No database change. Tests: the Worker suite (156 pass locally) now fails if the member token is forwarded, and a test reads the migrations and fails if a later migration restores a member upload policy.
2. **Activity sharing could never start on a phone.** `ActivityMonitorService` (#55) was missing from `AndroidManifest.xml`, so Android silently ignores `startForegroundService`. It also needs `foregroundServiceType="specialUse"` and a stated purpose on Android 14+. Fix: declared, not exported, with the purpose text. The ongoing notification now uses a custom M icon instead of a stock system icon. New JVM test `ManifestDeclaresComponentsTest` fails if any service, receiver or activity in the source is not declared (it failed before the fix, 3/3 pass after).
3. **Release workflow hardening (#54).** Before the signing key is used it now refuses a tag that is not on `main`, runs the secret scan and unit tests, and after the build it verifies the APK signature, refuses the Android debug key, and prints the signing certificate fingerprint to the job summary. The decoded keystore is always deleted. Concurrent releases are serialised.
Honest limits:
- Fix 1 rests on reading the migrations. If you edited Storage policies by hand in the Supabase dashboard, the old code might have worked; the new code works either way. I could not call your Supabase project.
- The release workflow runs only on an `android-v*` tag, so my changes to it have **not** run. I tested the signature-check script against sample `apksigner` output (good, debug-key and unreadable cases) but never against a real signed APK.
- The manifest and icon change compile only in CI. No device test.
- Not changed: uploads are now public immediately with no moderation, and replaced pictures stay in storage (free tier is 1 GB). Both are your product decisions; see KNOWN_LIMITATIONS.

### Gate 3 — first slice, Servers tab and channel chat: implemented, unit-tested locally, NOT device-verified (2026-12-15)
Branch `native/phase-3`, stacked on `native/post-merge-fixes` (PR #56). No database changes: it uses tables and functions already on `main`. The Gate 3 boxes above stay unticked on purpose, because most of the gate is still ahead.
Built:
- Servers tab: your servers, public servers to discover, create, join with a code or a pasted link, leave (owners have no Leave button).
- Channel chat for text channels: channel chips, history with "load older", day dividers, messages grouped like the website (same author within 5 minutes), tappable links, replies, edit your own message, delete your own (or anyone's if you own the server or your role may delete messages), copy text, copy the invite link, character counter.
- Updates by polling every 3.5 seconds while the chat is on screen. Realtime comes later.
- The Profile tab left the tab bar so Servers could join it (still five tabs). Profile opens from the Home card, like the website's account menu.
Evidence (what actually ran):
- Locally on the JVM: 39 data-layer tests (queries, writes, rules, grouping, link splitting, timestamps). Grouping and link expectations come from running the website's own `groupMessages` and `splitLinks` under Node, not from my reading of them.
- Locally on the JVM: 19 view-model tests against an in-memory fake of the REST API. The committed versions use the real `androidx.lifecycle` and `kotlinx-coroutines-test`, which I do not have here, so I ran copies against a tiny stand-in for `ViewModel` and an unconfined dispatcher. The committed form runs only in CI.
- Mutation checks (a bug put into a scratch copy, the test must fail): the group-window comparison, the "newest message deleted by someone else" case, and the "network error while sending" wording each made tests fail.
- `NewerJavaApiGuardTest`, `ManifestDeclaresComponentsTest` and the CI secret scan pass on the new code.
Found and fixed by my own review before this slice was submitted (none of these reached `main`):
1. A message deleted by someone else, when it was the newest one, would never leave the screen: the refresh kept everything newer than the fresh page. `Timeline.reconcile` now knows which message was newest when the request went out.
2. Two `.reversed()` calls would crash on Android before 15 (compileSdk 35 declares the Java 21 `List.reversed`). Replaced with `sortedBy`. The existing guard test would have caught it in CI.
3. Timestamps like `2026-12-14T09:13:00.123456+00:00` are parsed with `OffsetDateTime` (new `Timestamps.parse`). My Phase 2 notification times used `Instant.parse`, which I believe fails on Android 8 to 11 for that format and would show blank times. I could not reproduce that here (local JDK is 17), so treat it as very likely, not proven.
Not verified, said plainly:
- CI on `97f59cd` (PR #57): "Refuse privileged secrets", "Unit tests" and "Build debug APK" all green. That was the first compile of the new Compose screens and navigation, and the first run of the view-model tests against the real `androidx.lifecycle` and `kotlinx-coroutines-test`. I cannot download the test report from here, so I do not quote a test total.
- No emulator or phone. Scrolling at the top and bottom of the list, the keyboard, long-press, and the composer position above the tab bar have never been seen running.
- No live call to Supabase or the Worker. Request shapes follow the website's queries and are tested against fakes.
Not built yet in Gate 3: attachments (shown or sent), reactions, pins, search, mention picker, member list, roles and moderation screens, Supabase Realtime, server settings. Voice channels are not shown at all (no RTC).
Status: Implemented, Unit-tested (JVM locally and in CI), CI-compiled. Emulator-tested: no. Physical-device-tested: no.
