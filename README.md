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
| Accounts and profiles | Email sign-up, avatar and banner, bio, public profile at `/u/<username>` |
| Roblox verification | Link a Roblox account by putting a one-time code in your Roblox "About" blurb. An account can only be linked to one MIZAKI member. |
| Achievements | Milestones awarded automatically (including Roblox badge counts), secret achievements, and an admin "Achievement Studio" |
| Servers (beta) | Create or join servers with an invite link or code, Discover public servers, text channels with realtime messages, edit/delete your own messages, load older history |
| Roles and moderation | Owner, Admin, Moderator and Member roles with ranks. Nobody can promote, demote, kick or edit anyone at or above their own rank. |
| Mobile and desktop | Drawers for servers, channels and members on small screens; a three-column layout on large ones; four themes (dark, midnight, AMOLED, light) |

Not built yet: voice channels, direct messages, file uploads in chat, notifications.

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
