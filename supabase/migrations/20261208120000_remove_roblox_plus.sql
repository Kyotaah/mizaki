-- MIZAKI: remove the self-reported Roblox Plus sign.
-- Date: 2026-12-08
--
-- Roblox gives apps no way to check Plus, so the sign was dropped. This removes the
-- one column it added to profiles (roblox_plus, from 20261207120000_roblox_showcase.sql).
-- Dropping the column also removes its update grant. Nothing else uses it.
--
-- Safe to run whether or not the earlier file was run, and safe to run twice.
-- How to apply: Supabase Dashboard > SQL Editor > paste this whole file > Run.

begin;

alter table public.profiles drop column if exists roblox_plus;

commit;
