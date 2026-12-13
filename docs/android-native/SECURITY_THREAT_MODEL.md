# Security threat model (Phase 0)

| # | Threat | Today | Mitigation in native app |
|---|---|---|---|
| 1 | Secret in APK | Anon key is public by design | Only anon key + URL via build config. CI check that fails on `service_role`/secret patterns. |
| 2 | Token theft from device | n/a | Refresh token encrypted with Keystore AES-GCM; `allowBackup=false`; no tokens in logs. |
| 3 | Man in the middle | HTTPS | `usesCleartextTraffic=false`; network security config; consider pinning only if rotation plan exists. |
| 4 | Malicious deep links | n/a | Verified App Links only for the MIZAKI host; validate invite codes against `^[A-Za-z0-9_-]+$`; never auto-act. |
| 5 | Rate limit by shared IP | Worker limiter keys on IP; mobile NAT shares IPs | Backoff on 429 with `Retry-After`. Proposal: key by user id after auth (Worker change, approval). |
| 6 | Invite code leak | Public server `invite_code` readable by any authenticated user | Do not rely on invite secrecy for public servers; document. Fix needs a policy change (approval). |
| 7 | Media abuse | Avatar/banner moderated. Chat media is not scanned. MIME/size enforced by bucket. | Client checks size/MIME before upload; no scanning claimed. |
| 8 | Screenshot of view-once media | Feature absent | If built: `FLAG_SECURE` plus honest note that cameras and rooted devices can still capture. |
| 9 | Presence privacy (Mochy) | Opt-in, default off, visibility default friends | Keep default off. Revoke clears local token. Bridge token stored in Keystore. |
| 10 | Push payload leaks | n/a | Generic push text; fetch content after open. |
| 11 | Updater tamper | n/a | HTTPS, SHA-256, APK signature must match installed signer, Android installer confirmation. |
| 12 | WebView injection | #51 uses a WebView | Native app has no WebView main UI. Any link preview opens in the system browser. |
| 13 | Debug-signed release | n/a | Release only from protected secrets; CI refuses debug key for release. |
| 14 | RLS gaps | Reviewed in audit, see backend map | Backend tests required for any new table (RLS on, policies, indexes). |
| 15 | Password in Worker call | `/api/profile/username` takes password | Send over HTTPS only; never log; clear from memory after. |
| 16 | Shared activity leaks to strangers | Activity can reveal app/game usage | Activity tables are service-role-only; profile reads pass through Worker checks for Everyone/Friends/Nobody; sharing defaults off; friendship lookup failures return no activity. |
| 17 | Forged game integration | A normal client could label activity as a connected game | Signed-in clients may publish only manual/Android sources; paired tokens may publish only game-sdk; Mochy is server-adapter-only. Connector tokens are hash-stored and revocable. |
| 18 | Stale activity after stop/revoke | A disconnected source may leave an activity visible | 90-second server expiry, scheduled cleanup, explicit clear on global opt-out and game connector revocation. |
| 19 | Over-collection from Android | App usage metadata can be sensitive | Usage Access is user-granted; allow-list is local; only foreground package ID and display label are sent. No notification, message, accessibility, browser or app-content inspection.

Not verified: Supabase dashboard settings (email confirmation, redirect URL allowlist, JWT expiry, Realtime limits) cannot be read from the repo. Needs the owner to confirm.
