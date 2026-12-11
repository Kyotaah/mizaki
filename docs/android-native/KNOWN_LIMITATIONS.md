# Known limitations (Phase 0, honest list)

Nothing native is built yet. Limits that already exist:
- No Android SDK or network in the authoring sandbox. Compose code compiles only in CI. No emulator or device testing from here.
- Voice channels: no backend or RTC. Will show unavailable.
- Push notifications: no token storage or sender.
- Blocks, group DMs, message dedupe key, view-once media, per-device session list, account deletion: absent on main.
- Mochy: one device per account; presence expires after 90 s; needs notification access or browser/media sessions on the phone.
- Preferences are device-local on web, so cannot be mirrored.
- Decoration art must be redrawn natively (42 on main, more in #49).
- Worker rate limiting is per IP and per isolate; Worker re-validates JWT each call.
- `badges/scan` returns 503 unless `ROBLOX_API_KEY` is set. Roblox Plus detection does not exist.
- Two migrations share timestamp `20261208140000`. Works today; flag for ordering.
- Unverified: Supabase dashboard config, current prod data volumes, the stale Cloudflare build log (an old `previews` error; `wrangler.jsonc` now has it).
