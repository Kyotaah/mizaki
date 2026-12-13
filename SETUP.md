# MIZAKI setup checklist

Everything below is free. Do the steps **in this order** and the live site never breaks halfway: the database change is safe to apply *before* the new code goes live.

> You already have a Supabase project and a Cloudflare Worker named `mizaki`. This guide only covers what is **new or changed**.

---

## 1. Supabase (about 5 minutes)

### 1a. Run the new migration

1. Open your project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Left menu → **SQL Editor** → **New query**.
3. Open `supabase/migrations/20261204100000_security_and_chat_core.sql` from this repo, copy **all** of it, paste it in, and press **Run**.
4. You should see *Success. No rows returned.* It is safe to run twice.

What it does:

- Locks down the Roblox-link columns so only the Worker can set them (this closes a hole where a member could mark themselves "verified" or claim someone else's Roblox account).
- Creates the chat tables (servers, roles, members, channels, messages), their security rules, and the `create_server`, `join_server` and `rotate_invite_code` functions.
- Turns on Realtime for `messages`.

It does **not** touch your existing profiles or achievements data.

### 1b. Enable verified Roblox alternative accounts

1. Open `supabase/migrations/20261207100000_roblox_alt_accounts.sql` from this repo.
2. Copy the entire file into a new Supabase SQL Editor query and press **Run**.
3. Confirm it reports success. It is safe to run again.

This adds a verified alt-account table, public read-only visibility for those verified account names, a 10-alt limit enforced by the Worker, and a database function that swaps a promoted alt with the current main account in one transaction. It does not change existing main-account links.

### 1c. Enable Friends

1. Open `supabase/migrations/20261208100000_friends.sql` from this repo.
2. Copy the entire file into a new Supabase SQL Editor query and press **Run**.
3. Confirm it reports success. It is safe to run twice.

This creates the friend-request and friendship table with Row Level Security. Members can send requests, accept incoming requests, cancel outgoing requests, decline requests and remove existing friends. Only the intended recipient can accept a request; either participant can remove the relationship.

### 1d. Enable private-message replies and reactions

1. Open `supabase/migrations/20261207200000_dm_message_interactions.sql` from this repo.
2. Copy the entire file into a new Supabase SQL Editor query and press **Run**.
3. Confirm it reports success. It is safe to run twice.

This adds reply references and private-message reactions. Reaction reads are limited to conversation participants, and changes are made through a membership-checked database function. Message edits and deletes remain restricted to the message author.

### 1e. Check Realtime is on

**Database → Publications** → click `supabase_realtime` → `messages` should be listed. (The migration does this for you; this is just a double-check.)

### 1f. Auth redirect URLs

**Authentication → URL Configuration**

- **Site URL**: your live address (for example `https://mizaki.<your-subdomain>.workers.dev` or your custom domain).
- **Redirect URLs**: add `https://<your-live-address>/**` and, if you develop locally, `http://localhost:5173/**`.

Invite links (`/join/<code>`) and email confirmation links need this to land on the right page.

### 1g. Where the keys are (for step 2)

**Project Settings → API Keys**

- **Publishable / anon key** → goes in the app *build* (`VITE_SUPABASE_ANON_KEY`).
- **Secret key** (`sb_secret_…`, or the legacy `service_role` key) → goes in the Worker as the secret `SUPABASE_SECRET_KEY`. Never put it in the app build or in GitHub.

### 1h. Turn on Rozaki and avatar decorations (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261206120000_rozaki_and_decorations.sql`, copy **all** of it (the contents, not the file name), paste it in, and press **Run**.
3. You should see *Success. No rows returned.* It is safe to run twice.

It creates the wallet, the ledger and the 30 decorations, and starts paying Rozaki for chat, achievements, Roblox verification and the daily check-in. Until you run it, the Shop shows "not open yet" and everything else keeps working. Run `1a` first if you have not.

To give a member Rozaki yourself (a prize, an event), run this in the SQL editor with their user id:

```sql
select public.rozaki_credit('<user uuid>', 500, 'grant', gen_random_uuid()::text, 'Event prize');
```

### 1i. Turn on Roblox badges and last played (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261207120000_roblox_showcase.sql`, copy **all** of it (the contents, not the file name), paste it in, and press **Run**.
3. You should see *Success. No rows returned.* It is safe to run twice.

It adds a table that keeps a saved copy of each linked member's Roblox badges. Until you run it, profiles look the same as before.

Then run `supabase/migrations/20261208120000_remove_roblox_plus.sql` the same way. It removes a Plus switch column that an earlier version of this update added. If you never ran the earlier file, running both in order is still fine. The Worker secret `ROBLOX_API_KEY` (already used for achievements) is what reads game badges. Without it you still get the Verified tick and Roblox's own badges.

### 1j. Turn on unread badges (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261208140000_unread_messages.sql`, copy **all** of it, paste it in, and press **Run**.
3. You should see *Success. No rows returned.* It is safe to run twice.

It adds functions to mark conversations as read and count waiting messages. Existing messages count as already read. Until you run it, the app works as before, but unread badges will not appear.

### 1k. Enable chat media and voice messages (required for attachments)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261208160000_chat_media_attachments.sql`, copy **all** of it, paste it in, and press **Run**.
3. Confirm it reports *Success. No rows returned.* It is safe to run again.

This creates the private `chat-media` Storage bucket, upload/read policies, and the attachment metadata columns used by server chat, DMs, and recorded voice messages. The server owner is included in the server-membership checks. Without this migration, uploads can fail with a Storage permission error even when the account owns the server.

### 1l. Enable Mochy Music Rich Presence (required for the companion)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261208210000_mochy_rich_presence.sql`, copy **all** of it, paste it in, and press **Run**.
3. Confirm it reports *Success. No rows returned.* It is safe to run again.

This adds the private pairing, linked-device and sharing-settings tables plus the short-lived listening-presence table. Device credentials are stored only as hashes. Row Level Security enforces Everyone/Friends/Nobody visibility on public profiles; the default is sharing off and Friends visibility. Make sure you have already run **1c (Enable Friends)** before this migration, because Friends visibility checks accepted friendships. Apply this migration before deploying the Rich Presence Worker code.

### 1m. Grant the Worker access to Mochy tables (required fix)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261208230000_mochy_service_role_grants.sql`, copy the full file, paste it in, and press **Run**.
3. Confirm it reports success. It is safe to run again.

This grants the server-only Mochy tables to the Worker's `service_role`. It does not expose pairing hashes, device tokens or sharing settings to browser users; Row Level Security and the existing public presence-read policy remain in place.

### 1q. Enable the shared Phase 2.5 activity presence API

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261214100000_activity_presence.sql`, copy **all** of it, paste it in, and press **Run**.
3. Confirm it reports *Success. No rows returned.* It is safe to run again.

This creates the shared, multi-source activity store, opt-in settings, and hashed game-integration pairing/device tables. All four tables are service-role-only; Web and Android clients must use the Cloudflare Worker API so the same Everyone/Friends/Nobody rules are enforced for every profile viewer. Sharing defaults off, Friends visibility is the default, and activity expires after 90 seconds. Run the existing Friends migration (step 1c) before relying on Friends visibility. Apply this migration before deploying the Phase 2.5 Worker code. This migration does not alter the legacy Mochy tables. The shared engine works without the optional Mochy migration; if you use the Mochy Bridge, also apply steps 1l and 1m so its existing music card and shared activity stay synchronized.

### 1n. Add 53 more avatar decorations (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261209100000_more_decorations.sql`, copy the full file, paste it in, and press **Run**.
3. Confirm it reports success. It is safe to run again.

The Shop then lists 93 decorations, still ones first and cheapest first. Run step 1h first if you have not. Until you run this, the app shows only the decorations the database knows about.

### 1o. Turn on profile effects (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261209110000_profile_effects.sql`, copy the full file, paste it in, and press **Run**.
3. Confirm it reports success. It is safe to run again.

Profile effects play across the whole profile card and are bought with Rozaki in the Shop. Run step 1h first. Until you run this, the Profile effects section stays hidden.


### 1p. Turn on the Discord features (optional, new)

1. **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261209120000_discord_features.sql`, copy the full file, paste it in, and press **Run**.
3. Confirm it reports success. It is safe to run again.

This adds pinned messages, @mention and reply notifications, message search, server nicknames, slowmode, timeouts, a 90-day audit log, online / idle / do not disturb / invisible status with a custom status, and "Seen" receipts in direct messages. Typing indicators and who-is-online use Supabase Realtime and need no tables. Until you run it, the app keeps working and the new buttons explain what is missing.
---

## 2. Cloudflare (about 5 minutes)

Open **Workers & Pages → mizaki → Settings**. (Menu labels move around now and then; the names below are what to look for.)

### 2a. Runtime secrets (already set if the site works today)

Under **Variables and Secrets**, make sure these exist as type **Secret**:

| Name | Value |
| --- | --- |
| `SUPABASE_SECRET_KEY` | the Supabase secret key from step 1d |
| `ROBLOX_API_KEY` | your Roblox Open Cloud key. It needs the **`user.inventory-item:read`** permission. |

`SUPABASE_URL` is already in `wrangler.jsonc`, so you don't add it.

### 2b. Build settings

Under **Build** (Workers Builds):

- **Build command**: `npm run build`
- **Deploy command**: `npx wrangler deploy`
- **Build variables** (these are separate from the runtime secrets above): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`

### 2c. Cron

Nothing to click. The hourly schedule lives in `wrangler.jsonc` and is applied on deploy. Afterwards you can see it under **Settings → Trigger Events**.

---

## 3. Merge and deploy

1. Open the pull request for this work on GitHub and wait for the **CI** check to go green.
   - The CI run is the first time the app is compiled against the real `react`, `supabase-js` and `react-router` packages. If it shows a type error, send me the message and I'll fix it.
2. Click **Merge**. Cloudflare builds and deploys automatically.

---

## 4. Check that it worked

1. Visit `https://<your-live-address>/api/health`. You should see `{"ok":true,"supabase":true,"robloxApiKey":true}`. A `false` tells you which secret is missing.
2. Sign in → **Servers** → **Create a server**. You land in `#general`.
3. Open the invite link in a private window with a second account. Both sides should see messages appear instantly.
4. On your phone, open the same page. Servers, channels and members are in slide-over panels. Long-press a message for Reply, Copy, React, Edit or Delete; private messages use the same interaction menu.

---

## Good to know (free tier)

- **Supabase pauses a free project after about a week with no activity.** If the site suddenly shows errors after a quiet week, open the Supabase dashboard and click **Restore project**. No data is lost.
- **Realtime connection cap**: the free plan allows roughly 200 people connected at once. That is plenty to start; if you outgrow it, chat still works, new people just won't get live updates until others leave.
- **Limits can change.** Check [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [Supabase pricing](https://supabase.com/pricing) if something stops working unexpectedly.
- **Clean-up**: old preview/fresh-install notes (`supabase/schema.sql`, Cloudflare *Pages*, `_redirects`) no longer apply. The site is a Worker with static assets, and `supabase/migrations/` is the source of truth.

## Optional: lockfile

The repo has no `package-lock.json`, so installs aren't pinned. When you have a terminal (or a GitHub Codespace), run `npm install`, commit the generated `package-lock.json`, then change `npm install` to `npm ci` in `.github/workflows/ci.yml`.

## Fresh database instead of your live one

Only if you ever start a brand-new Supabase project: run every file in `supabase/migrations/` in filename order. Never do this on your live project.
