# Proposed migrations (not applied)

Nothing in this folder runs by itself. The website's migrations live in `supabase/migrations` and are pasted into the Supabase SQL editor by hand. These are drafts for approval.

## Blocking members: `20261214000000_blocks.sql`

**Needs your yes before anyone applies it, and before the Android app gets any blocking code.**

### What it adds
- One table, `blocks` (who blocked whom). RLS: you can read and delete only your own blocks. Nobody can insert directly.
- `block_member(user)`: adds the block and removes any friendship or pending request between the two of you, in one step.
- Two triggers: a blocked pair cannot send each other friend requests or one-to-one DM messages (either direction).

### What it does not do
- It does not tell the blocked member. The refusal text is the same for both sides.
- It does not delete old messages.
- It does not hide anyone's messages in shared servers. The app does that on the phone (Phase 3).
- It does not touch group DMs (they don't exist yet).
- It changes no existing table, column, policy or row.

### Evidence
Run on a local Postgres 16 with every existing migration applied first, using a small Supabase-like shim (roles, `auth.uid()`, storage). `blocks.test.sh`: **37 checks pass**: direct inserts refused, anon refused, self-block and unknown member refused, idempotent, blocked member can't see the block, friendship removed, unrelated requests untouched, both directions refused for requests and DMs, old messages kept, group conversations unaffected, only the blocker can unblock, deleting a user removes their blocks, applying twice is harmless, rollback removes everything and leaves friends and DMs working.
`blocks.test.sh` refuses to run unless the database name starts with `mz`, `scratch` or `test` and has 20 users or fewer, because it truncates `auth.users`.
Not tested: the real Supabase project (no access from here), Realtime, and load.

### To apply, if you approve
1. Supabase dashboard, SQL editor, paste `20261214000000_blocks.sql`, run.
2. To undo: paste `20261214000000_blocks_rollback.sql`. It deletes the `blocks` table and every block in it.

### Questions for you
- Should a blocked member still be able to open your profile? (The draft doesn't change profile visibility, so yes, like Discord.)
- Is "blocked members can't DM or friend you" enough for v1, with message hiding in servers coming with Phase 3?

### What I'd build on Android after approval
A "Blocked members" list (Settings), Block and Unblock on friend rows and search results, and the friend and DM errors shown as the server words them. Until the table exists the app would simply not show these.

## Still to propose later
Push tokens, group DMs and a send-dedupe key (from ADR-005). Each will come with the same kind of draft, tests and rollback.
