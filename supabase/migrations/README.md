# Supabase migrations

Ordered, timestamped SQL files. Together they describe the whole MIZAKI database; `supabase/schema.sql` is the old Phase 1 snapshot and is kept only for reference.

| File | What it does | Live project |
| --- | --- | --- |
| `20261130110000_initial_schema.sql` | Baseline for a **fresh** project: profiles, achievements, Roblox verification tables | Never run on the live project |
| `20261130130000_expand_achievement_rarities.sql` | More achievement rarity levels | Earlier change, not part of this update |
| `20261130150000_signup_profile_rules.sql` | Username and display-name rules | Earlier change, not part of this update |
| `20261204100000_security_and_chat_core.sql` | Locks down Roblox-link columns; adds servers, roles, members, channels, messages, invites, Realtime | **Run this one** (see `SETUP.md`) |
| `20261207100000_roblox_alt_accounts.sql` | Adds verified Roblox alternative accounts, public alt visibility, and transactional main-account switching | **Run this one** before deploying alt-account UI |
| `20261207120000_roblox_showcase.sql` | Adds the saved Roblox badges table (and a Plus switch column that the next file removes) | **Run this one** (optional, `SETUP.md` step 1i) |
| `20261208120000_remove_roblox_plus.sql` | Removes the Plus switch column | **Run this one** after the file above |
| `20261208140000_roblox_complete_badge_collection.sql` | Adds indexed badge rows and resumable scan state for the full Roblox game-badge gallery | **Run this one** before using the complete gallery |
| `20261208160000_chat_media_attachments.sql` | Adds private media attachments to server messages and DMs, with chat-membership Storage access | **Run this one** before using chat attachments |
| `20261208160000_chat_media_attachments.sql` | Adds private chat-media storage for DMs and server channels, attachment metadata, validation limits, and storage access policies | **Run this one** before sending chat attachments |
| `20261208140000_unread_messages.sql` | Adds `mark_dm_read` and `dm_unread_counts`, marks existing DMs as read, enables friend-request Realtime | **Run this one** (optional, `SETUP.md` step 1j) |
| `20261208210000_mochy_rich_presence.sql` | Adds one-time Mochy companion pairing, hashed device credentials, opt-in settings and visibility-aware expiring playback presence | **Run this one** before deploying Mochy Rich Presence UI and Worker routes |
| `20261214100000_activity_presence.sql` | Adds the shared Phase 2.5 activity settings and multi-source expiring activities; tables are Worker-only | **Run this one** before deploying the Phase 2.5 Worker API |
| `20261209100000_more_decorations.sql` | Adds 53 more avatar decorations and renumbers the shop order (still first, cheapest first) | **Run this one** (optional, `SETUP.md` step 1n) |
| `20261209110000_profile_effects.sql` | Adds profile effects: catalogue, ownership, `buy_profile_effect`, `equip_profile_effect` and `profiles.profile_effect_id` | **Run this one** (optional, `SETUP.md` step 1o) |
| `20261209120000_discord_features.sql` | Adds pins, mention/reply notifications, message search, nicknames, slowmode, timeouts, audit log, status and DM read receipts, with all limits enforced in the database | **Run this one** for the Discord features (`SETUP.md` step 1p) |

## Rules

1. Never reset, drop or recreate the populated production database.
2. New migrations are written to be re-runnable (`if not exists`, `drop … if exists`, `create or replace`), but still read them before running on production. The baseline file is for empty projects only.
3. New migrations: new timestamped file, additive where possible, safe for existing rows.
4. Running a file in the Supabase SQL Editor does not record it in Supabase's own migration history. This repo is the record.
5. Production row counts at the time of the last audit (2026-11-30): profiles 2, achievement_admins 1, achievement_definitions 14, achievement_progress 0, roblox_link_verifications 0, user_achievements 7. Compare before and after a migration.

## Tested how

The migrations are applied in order to an empty PostgreSQL 16 database with a small stand-in for Supabase's `auth` and `storage` schemas, then checked by 89 SQL assertions (who can read, post, edit, delete, kick, promote and edit roles, plus the Roblox-link lockdown). That is not a real Supabase project, so check the result after you run it (see `SETUP.md`, step 4).
