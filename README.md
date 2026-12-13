# MIZAKI

A community platform for Roblox players, developers and scripters: profiles you can verify against your real Roblox account, achievements, and **servers with live text channels** that work the same on phone and desktop.

Everything runs on free tiers (Cloudflare Workers + Supabase). Nothing here needs a paid plan.

## Design

The interface follows iOS conventions: large titles that fold into the top bar, grouped lists, frosted glass bars, a floating tab bar on phones, bottom sheets you can drag down, and spring animations. It adapts from phone to desktop and has four themes (Dark, Midnight, AMOLED, Light) plus a choice of accent colours, all in Settings.

| Where | What lives there |
| --- | --- |
| `src/styles/tokens.css` | Colours, type scale, spacing, motion curves and the four themes |
| `src/styles/components.css` | Buttons, lists, switches, sheets and the other building blocks |
| `src/styles/shell.css`, `pages.css`, `chat.css`, `admin.css` | The app frame and page styles |
| `src/components/Glyph.tsx` | The custom icon set used for achievements (no emoji anywhere) |
| `public/fonts/` | Self-hosted Inter, so no external font requests are made |

Achievement icons are stored as `glyph:<name>` (for example `glyph:trophy`), or an image link. Older rows that stored an emoji still display as the closest custom glyph.

## What you can do

| Area | What it does |
| --- | --- |
| Accounts and profiles | Email sign-up, avatar and banner, bio, public profile at `/u/<username>`, verified Roblox main and alternative accounts |
| Roblox verification | Link a Roblox account by putting a one-time code in your Roblox "About" blurb. An account can only be linked to one MIZAKI member. |
| Achievements | Milestones awarded automatically (including Roblox badge counts), secret achievements, and an admin "Achievement Studio" |
| Servers (beta) | Create or join servers with an invite link or code, Discover public servers, text channels with realtime messages, reactions, reply/copy/edit/delete your own messages, load older history |
| Roles and moderation | Owner, Admin, Moderator and Member roles with ranks. Nobody can promote, demote, kick or edit anyone at or above their own rank. |
| Friends | Search members, send and manage friend requests, accept requests and remove friends |
| Direct messages | One-to-one private conversations with realtime updates, replies, reactions, edit/delete and a polling fallback |
| Unread badges | Counts for unread DMs and friend requests, unread styling and timestamps in the conversation list, day dividers in chats, and the total in the browser tab title |
| Discord features | Pinned messages, @mentions and reply notifications, message search, typing indicators, online / idle / do not disturb / invisible status with a custom status, server nicknames, slowmode, timeouts, an audit log and "Seen" receipts in DMs. Not included: voice channels, polls, group DMs |
| Pickers | One custom picker replaces every dropdown: a spring pop-over on desktop and a bottom sheet on phones, with icons, descriptions and search |
| Message interactions | Long-press/context menus with Reply, Copy, React, Edit and Delete across server channels and DMs |
| Rozaki and shop | MIZAKI's own currency. Earn it by chatting, unlocking achievements, verifying Roblox and checking in daily; spend it in the Shop on avatar decorations. |
| Avatar decorations | 93 hand-drawn decorations (44 still, 49 animated) that sit around your avatar in chat, member lists and profiles. The profile card picks up a glow in the decoration's colour. |
| Profile effects | 19 effects that play across a whole profile card (petals, snow, code rain, aurora, thunderstorm and more), bought with Rozaki and shown on your profile and anyone's view of it. |
| Roblox profile showcase | Two badge rows on a linked profile (Roblox's own badges, and game badges with a "See all" sheet) and a last played game. |
| Mobile and desktop | Drawers for servers, channels and members on small screens; a three-column layout on large ones; four themes (dark, midnight, AMOLED, light) |

Not included in this update: group DMs, voice channels and polls.

## Rozaki and avatar decorations

Everything about money is enforced in Postgres (`supabase/migrations/20261206120000_rozaki_and_decorations.sql`), never in the browser. The browser can only call four functions: `get_wallet`, `claim_daily`, `buy_decoration` and `equip_decoration`.

| Way to earn | Amount |
| --- | --- |
| Welcome gift | 100, once |
| Chat message | 1, or 2 on weekends (Asia/Manila time). At most one paid message every 8 seconds and 200 a day; messages shorter than 2 characters and servers with fewer than 2 members pay nothing |
| Achievement | Common 25, Uncommon 50, Rare 100, Epic 200, Legendary 500, Mythical 1,000, Secret 300, Limited 300 (once each) |
| Roblox verified | 150, once |
| Daily check-in | 20 + 5 per day of streak, up to 55 |

Decorations cost 150 to 500 (still) and 600 to 2,500 (animated). A purchase is one atomic update, so a balance can never go negative, and `profiles.decoration_id` can only be changed through `equip_decoration`.

- **Apply it:** open the Supabase SQL editor, paste the *contents* of the migration file and run it. Until then the Shop shows "not open yet" and the rest of the site is unaffected.
- **Give someone Rozaki** (prizes, events), in the SQL editor: `select public.rozaki_credit('<user uuid>', 500, 'grant', gen_random_uuid()::text, 'Event prize');`
- **Change the weekend timezone** by editing `rozaki_local_day` and `rozaki_is_weekend` in the migration.
- **Add a decoration to the second collection:** add a spec to `src/components/decorations/catalog-extra.ts` using an existing family (ring of shapes, bezel, headwear, orbit, rise, loop, pulse, equalizer, storm), then regenerate the seed in `20261209100000_more_decorations.sql`. The test fails if they disagree.
- **Add a profile effect:** add it to `src/components/profile-effects/catalog.ts` and to the seed in `20261209110000_profile_effects.sql`.
- **Add a decoration:** draw it in `src/components/decorations/art-static.tsx` or `art-animated.tsx`, add it to `catalog.ts` and to the seed in the migration. A test (`worker/tests/rozaki-catalog.test.ts`) fails if the three disagree.
- Rozaki has no real-money value and cannot be bought.

## MIZAKI Rich Presence — Phase 2.5

The unified cross-platform Rich Presence implementation is being developed in [draft PR #55](https://github.com/Kyotaah/mizaki/pull/55). It provides one privacy-aware activity model for supported games, Android foreground apps, Mochy Music and custom status, with Web and native Android profile cards. Sharing defaults off; visibility is enforced by the Worker; stale activity expires automatically. See [the Phase 2.5 architecture and API](./docs/phase-2.5-rich-presence/README.md) and [the game integration contract](./docs/phase-2.5-rich-presence/GAME_INTEGRATION.md).

The existing Mochy Media3 bridge remains one adapter within that system. Its detailed listening card and companion pairing flow are documented in [`docs/mochy-rich-presence.md`](./docs/mochy-rich-presence.md).

## Roblox profile showcase

- **Where the data comes from:** the Worker (`POST /api/roblox/showcase/refresh`) asks Roblox, saves the answer in `roblox_showcase`, and profiles only read the saved copy. A copy older than 6 hours is refreshed when a signed-in member opens the profile; members can refresh their own every 5 minutes.
- **Game badges** come from the Open Cloud inventory (`ROBLOX_API_KEY`). Roblox's own badges come from its public account-information endpoint.
- **No Roblox Plus sign.** Roblox gives apps no way to check Plus, so MIZAKI does not show one. The blue Verified badge is real: it comes from Roblox.
- **Last played is the game of the latest badge.** Roblox does not share a last-played game. It is only shown when every badge was read.
- Only the main Roblox account is shown, not alternative accounts.

## How it fits together

```
Browser (React + Vite)  ──►  Supabase (Auth, Postgres + Row Level Security, Realtime)
        │
        └──►  /api/*  Cloudflare Worker  ──►  Roblox APIs, Supabase (service key)
                      └─ hourly cron: slowly refreshes Roblox badge milestones
```

- **`src/`** – the app. Pages are lazy-loaded so the first load stays small. Chat talks straight to Supabase; security is enforced by the database, not the browser.
- **`worker/`** – the `/api/*` back end (Roblox lookups, verification, achievement checks, admin tools) and the cron job. It is split into `routes/`, `lib/` and `jobs/`, and has its own tests.
- **`supabase/migrations/`** – the database, as ordered SQL files. These are the source of truth.

## Run it locally

Requires Node 20.19+ (Node 22 to run the Worker tests).

```bash
npm install
cp .env.example .env     # add your Supabase URL and anon key (optional)
npm run dev
```

Without Supabase keys the app starts in a local preview mode (fake accounts stored in your browser only; servers and chat need a real account).

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run typecheck` | Type-check the app and the Worker |
| `npm test` | Worker unit tests (rate limiting, validation, Roblox sweep, API routes) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run check` | All of the above |

## Deploying

See **[SETUP.md](./SETUP.md)** for the exact click-by-click steps for Supabase and Cloudflare.

## Security notes

- The browser only ever holds the Supabase **anon** key. The **secret** key and the Roblox key live as Cloudflare secrets and never reach the browser.
- Profiles can no longer write their own Roblox link fields from the client; only the Worker can, after the verification code is confirmed.
- Chat rules (who can read, post, edit, delete, kick, promote) are Postgres Row Level Security policies plus triggers, so a modified client cannot bypass them.
- Messages are rendered as plain text; only `http(s)` links are made clickable, with `rel="noopener noreferrer nofollow"`.
- Never share your `.ROBLOSECURITY` cookie or password with anyone. MIZAKI never asks for them.

## Free-tier behaviour worth knowing

- A free Supabase project **pauses after about a week without activity**. Open the dashboard and click *Restore* if that happens; data is kept.
- The Worker stays inside the free plan's per-request limits: the hourly sweep checks a handful of members each run, oldest-checked first, so large communities are covered over time rather than in one burst.
- Realtime on the free plan has a cap on simultaneous connections (roughly 200). The app only keeps one chat channel open at a time to stay well inside it.
