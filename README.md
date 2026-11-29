# MIZAKI HUB — Phase 1 Foundation

A mobile-first gaming hub foundation built with React, TypeScript, Vite, Supabase-ready authentication, and Cloudflare Pages deployment.

## What's included

- Minimal dark MIZAKI visual identity
- Responsive desktop and mobile navigation
- Dashboard and roadmap overview
- Account/profile screens
- Supabase email/password authentication integration
- Supabase profile persistence with Row Level Security schema
- Local preview mode when Supabase is not configured
- PWA manifest and Cloudflare Pages SPA fallback
- No paid service is required to run the frontend locally or deploy the static shell

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- A GitHub account for the easiest Cloudflare Pages deployment
- Optional: free Supabase project for real accounts and cloud profiles

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open the local URL printed by Vite. On Android, use a browser-based development environment such as StackBlitz or a GitHub Codespace; the project itself is not an Android APK.

## Enable real authentication and profiles

1. Create a Supabase project.
2. Open Project Settings → API.
3. Copy the Project URL and publishable/anon key.
4. Put them in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
```

5. In Supabase SQL Editor, run `supabase/schema.sql`.
6. In Authentication → URL Configuration, add your local and deployed site URLs to the allowed redirect URLs.
7. Restart the dev server or redeploy after setting environment variables.

Only use the publishable/anon key in this frontend. NEVER expose a Supabase `service_role` key in browser code or GitHub.

When Supabase is not configured, the app offers an interactive local preview. Preview accounts are stored in this browser's localStorage and are NOT real accounts, secure authentication, or cloud-synced data.

## Deploy to Cloudflare Pages

1. Push this folder to a GitHub repository.
2. In Cloudflare Dashboard, open Workers & Pages → Create → Pages → Connect to Git.
3. Select the repository.
4. Framework preset: **Vite**.
5. Build command: `npm run build`.
6. Build output directory: `dist`.
7. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables if using Supabase.
8. Deploy. Cloudflare will provide a `*.pages.dev` address.

The `public/_redirects` file routes client-side paths back to `index.html`.

## Android-friendly workflow

You can edit files using GitHub's web editor or open the repository in StackBlitz on Android. For a full terminal and build process, use a browser-based development environment. Cloudflare Pages can build from GitHub, so you do not need to run the production build on your phone.

## Phase 1 boundaries

This release is the foundation, not the complete social platform. The following are intentionally not represented as working features yet: live chat, servers, voice/video, Roblox account linking, game statistics, friends, cloud notifications, and moderation tools. They need their own database design, authorization policies, integrations, and testing before launch.

## Next milestones

1. Finish Supabase project setup and test account flows.
2. Add profile avatar uploads and username validation.
3. Build Roblox public lookup and Badge Lab.
4. Design community, channel, membership, and message schema.
5. Implement realtime text chat with permissions and moderation.
