# Supabase migrations

This directory is reserved for ordered, timestamped SQL migrations for MIZAKI.

## Production database baseline (2026-11-30)

The live Supabase database was audited before introducing migration files. The existing production database is already populated and must not be reset or recreated.

The audit recorded six public tables:

- `achievement_admins`
- `achievement_definitions`
- `achievement_progress`
- `profiles`
- `roblox_link_verifications`
- `user_achievements`

Recorded data-preservation checkpoint:

| Table | Rows |
| --- | ---: |
| profiles | 2 |
| achievement_admins | 1 |
| achievement_definitions | 14 |
| achievement_progress | 0 |
| roblox_link_verifications | 0 |
| user_achievements | 7 |
| **Total** | **24** |

The audit also captured columns and defaults, constraints, foreign keys, indexes, RLS policies, table privileges, triggers, storage bucket settings, and storage object policies in the project maintenance notes.

## Safety rules

1. Never reset, drop, or recreate the populated production database as part of baseline setup.
2. Do not run a fresh-install schema against production where these tables already exist.
3. New migrations must be timestamped, reviewed, additive where possible, and safe for existing data.
4. Preserve the existing `supabase/schema.sql` until a separately reviewed replacement strategy is agreed.
5. Before and after each production migration, verify affected schema and row counts.
6. A SQL file committed here is not automatically applied to Supabase and is not automatically recorded as applied in Supabase migration history.

## Baseline status

The live schema has been inspected, but no executable baseline migration has been added or applied yet. The next step is to prepare a reviewed baseline/fresh-install schema from the audited definitions, then separately plan how production migration history will be reconciled without replaying table-creation statements against existing tables.
