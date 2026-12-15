# MIZAKI native Android: feature parity

Phase 0 audit. Source of truth: `main` at a186ef6 (includes PR #48). PRs #49, #50, #51 are open and NOT in main.
Status labels: Implemented / Unit-tested / Integration-tested / Emulator-tested / Physical-device-tested / Blocked.
Status below was audited through Phase 2 and was extended by PR #55 (Phase 2.5, merged). CI compilation/tests are not physical-device evidence. **No Phase 2.5 Android behavior is emulator- or device-tested yet.** "Backend on main" now includes the Phase 2.5 code, but code on main is not the same as migrations applied in Supabase or the Worker deployed.

| Area | Web today (main) | Backend support on main | Native plan | Gap / blocker |
|---|---|---|---|---|
| Sign in / sign up | Email + password, username check, email verification via `/auth/verify` | Supabase Auth | Phase 1 | Verification link opens a web URL. Needs an App Link or an in-app "I verified" check. Needs decision. |
| Password reset | Not found in web code | Supabase Auth supports it | Phase 1 (optional) | Web has no flow to mirror. |
| Session security | supabase-js localStorage | JWT + refresh | Keystore-encrypted session | Do not copy web storage model. |
| Profile (view/edit) | display name, bio, accent, appearance jsonb | `profiles` (clients may write a few columns only) | Phase 1/1.5 view (card, appearance, accent, banner, avatar + decoration). Phase 2 edit: name, bio, colors, effect, layout, corners, username (Worker), avatar/banner upload for review. Implemented, unit-tested, CI-compiled; not device-tested | Decoration picker is a later phase |
| Avatar / banner | Upload to Worker, published right after validation (changed in PR #53) | `POST /api/profile/media` (200, `status: published`, public URL) | Phase 2: Android sends the file and shows the result | No moderation step any more. Replaced pictures are not deleted from storage. |
| Username change | Worker + password re-check | `POST /api/profile/username` | Phase 2 | None |
| Email / password change | `auth.updateUser` after password re-verify; 30-day email cooldown | Supabase + trigger | Phase 6 | None |
| Sessions list | Only "sign out other sessions" | `signOut(scope: others)` | Phase 6 | No per-device list exists on the web either. |
| Friends | Request, accept, remove, search | `friendships` | Phase 2: search, send, accept, decline, cancel, remove. Implemented, unit-tested, CI-compiled; not device-tested | None |
| Blocking | Absent | Absent | Draft migration, rollback and 37 SQL checks written, NOT applied. No native code until approved | Needs your approval (`proposed-migrations/`). |
| Notifications | Settings are localStorage only; in-app inbox badges | `notifications` table and `mark_notifications_read` on main (discord_features migration); no push tokens | Phase 2 inbox (mentions/replies, mark all read, tab dots, 90 s refresh). Implemented, unit-tested, CI-compiled; not device-tested. Push is Phase 7 | Push needs FCM plus a push-token table (approval). Rows don't open servers until Phase 3. |
| Servers | Create, join by invite, leave, settings | RPCs `create_server`, `join_server`, `rotate_invite_code` | Phase 3 slice 1: your servers, discover, create, join (code or link), leave. Not device-tested. Settings and rotating invites still to do | Public servers expose `invite_code` to every authenticated user. |
| Channels | Text only | `channels` (text) | Phase 3 slice 1: channel chips and per-channel chat. Not device-tested | No categories, voice, announcements, private channels. |
| Server messages | Send, reply, edit, delete, react, attach | `messages`, 700 ms flood trigger | Phase 3 slice 1: send, reply, edit, delete, links, history, polling. Attachments and reactions still to do. Not device-tested | No client idempotency key (retry can duplicate). |
| Roles / permissions | 5 booleans, hierarchy | `server_roles`, guard triggers | Phase 3 slice 1: read only, to decide who may delete messages. Role and moderation screens still to do | No bans, timeouts, audit log on main (PR #50). |
| Member kick | Via delete policy | RLS | Phase 3 | None |
| DMs (1:1) | Send, reply, edit, delete, react, attach, unread | `dm_*`, `create_direct_message`, `mark_dm_read`, `dm_unread_counts` | Phase 4 | No privacy/friend/block check on create. |
| Group DMs | Absent | `is_group` column only | Phase 4 | Needs RPC (approval). |
| Pins, search, mentions | Absent on main | PR #50 | Gated on #50 | Probe or wait. |
| Media (chat) | Private bucket, 25 MB/file, 8 files, 50 MB/msg, 19 MIME types | Storage RLS, path `{uid}/{servers|dms}/{scope}/{uuid}.ext` | Phase 3/4 | No signed-upload endpoint. Native uploads directly with the user JWT (allowed). No GIN index on `attachments`. |
| View-once media | Absent | Absent | Phase 4 (only if approved) | Needs server-side design. Screenshots cannot be fully prevented. |
| Voice channels | "Voice & video" settings section only | None | Phase 3 | **Blocked**: no RTC. Show a labelled unavailable state. |
| Link previews | Worker | `GET /api/link-preview` | Phase 3 | None |
| Rozaki economy | Wallet, daily claim, shop, equip | RPCs `get_wallet`, `claim_daily`, `buy_decoration`, `equip_decoration` | Phase 1.5 shows equipped decoration art; wallet, shop, equip in Phase 6 | Decoration art exists only as web SVG/CSS (`src/components/decorations/*`, 42 catalog entries on main). Native must redraw it. |
| Achievements | Catalog, earned, rarities | tables + `POST /api/achievements/check` | Phase 1.5 read-only list (search, rarity filter, summary, responsive grid); award check in Phase 6 | None |
| Roblox link | Code in profile description, 5 min | `/api/roblox/verification/*` | Phase 6 | None |
| Roblox showcase / badges / alts | Read + refresh | tables + `/api/roblox/*` | Phase 6 | `badges/scan` needs `ROBLOX_API_KEY` (503 otherwise). |
| Mochy presence | Settings + pairing code for the companion app | `/api/mochy/*` | Phase 2.5 adapter | Existing Mochy-specific pipeline remains intact; its Worker updates also mirror into shared activity. Native Settings exposes pairing/sharing controls in PR #55. One bridge device per account; 90 s expiry. |
| Shared game/app presence | Web Connections settings + public profile cards in PR #55 (merged) | New `/api/presence/*` Worker API and additive migrations (merged in PR #55; running them in Supabase is a manual step I can't see) | Phase 2.5 | Native Settings/profile, explicit Android Usage Access monitor, device-local allow-list, paired game SDK, manual status, privacy, and expiry implemented in the draft. CI pending; physical-device test and production migration/deploy remain. No universal PC/game detection. |
| Admin | Achievements, awards, media review | `/api/admin/*`, `achievement_admins` | Later | Out of scope unless requested. |
| Settings | 13 sections, all prefs in localStorage | None server-side | Phase 1/1.5 theme, accent, glass, reduce motion (device-local); rest in Phase 6 | Preferences do not sync across devices. Native keeps them local too, or we add a table (decision). |
| Account deletion | Absent | Absent | Not planned | Play-store style requirement may apply if distributed; sideload only for now. |
| Updates | n/a | No update-metadata endpoint | Phase 7 | Needs a release feed (GitHub Releases can serve it). |
