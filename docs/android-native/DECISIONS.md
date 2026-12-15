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

## Phase 1.5 (design refinement, 2026-12-13)
- **ADR-012 Design parity is generated and tested, not hand-copied.** Colors, radii, durations, glyphs and decoration art are read from the website's own files by tests (and, for glyphs and decorations, by generators checked into `tools/`). Reason: two hand-maintained copies drift. Cost: the tests need the website sources above the module, so Android unit tests are run from the repo.
- **ADR-013 Hand-rolled backdrop blur.** Compose has no backdrop blur. The shell records the wallpaper and page into one `GraphicsLayer`, and each glass surface draws a blurred copy of it behind itself (`RenderEffect`, API 31+). Chosen over a third-party blur library (new dependency, same API floor). Fallback is a translucent fill.
- **ADR-014 Decorations come from the web art.** The web draws 93 decorations as SVG plus CSS keyframes. Redrawing them by hand would drift. A generator exports them to JSON, and a small native SVG and animation engine draws them in Compose. Chosen over `Lottie` or `AndroidSVG` (no CSS animation, new dependencies). Limits are in `KNOWN_LIMITATIONS.md`.
- **ADR-015 Newer-Java guard.** compileSdk 35 exposes Java 21 list methods that crash on JDK 17 and Android before 15. A unit test scans `app/src/main` and fails the build on them.

## Phase 2 (2026-12-14)
- **ADR-016 Writes, errors and secrets.** The HTTP layer now sends JSON bodies, multipart uploads, PostgREST writes and RPC calls. A 4xx from a write is a `Rejected` error that carries the server's own sentence (a wrong password is not an expired session; only 401 means sign in again). Request bodies are never copied into errors, and the publishable key is stripped from any message. Reads keep their old meaning.
- **ADR-017 Narrow saves.** Android saves only the columns that changed. The website upserts the whole profile row. Narrow saves can't overwrite a username or a picture by accident, and fit the column grants.
- **ADR-018 Images are checked before upload.** Type, size and file signature are checked on the phone with the same rules as the Worker, and the file is read with a size cap so a huge file is never loaded.
- **ADR-019 Blocking waits for approval.** It needs a table, so no native code depends on it until the migration is approved.

## Phase 3 (2026-12-15)
- **ADR-020 Polling first, Realtime later.** A chat on screen asks for newer messages every 3.5 seconds, and only while the screen is visible (it stops in the background). Every fifth round it re-reads the newest page so edits and deletions by other people show up within about 20 seconds. The calls go straight to Supabase, not through the Worker, so they do not use the Worker's free request budget. Realtime (a websocket) replaces this in a later slice, and polling stays as the fallback.
- **ADR-021 Servers replaces the Profile tab in the bar.** The bar stays at five tabs. Profile opens from the Home card, as the website's account menu does. Profile and Edit profile still highlight Home.
- **ADR-022 A write must prove it happened.** PostgREST answers 204 when row security hides a row, so deleting a message, leaving a server and editing a message ask for the changed rows back and treat an empty answer as a refusal with a clear sentence. The website's edit already fails on zero rows, but its message delete and its leave-server call do not check, so there a refused delete looks like success.
- **ADR-023 No automatic retry for sends.** There is no idempotency key on `messages`, so a retry could post twice. If the connection drops during a send, the draft stays in the box and the app says it could not confirm the message was sent and to look at the chat first. A dedupe key is one of the migrations you approved in principle; it is not built.
- **ADR-024 Invite links are cleaned before use.** `?` and `#` parts are dropped, then the last piece is lowercased. The website takes the last piece of the whole string, so `.../join/abc?utm=x` becomes `utm=x` there. Same results for plain codes and plain links.
- **ADR-025 Messages with attachments cannot be deleted from the app yet.** The website reads a message's attachments before deleting it, then removes the files from private storage. The app cannot show or remove attachments yet, so an app delete would leave the files behind and use up free-tier storage. The dialog says to use the website for now. Easy to reverse once attachments arrive.
