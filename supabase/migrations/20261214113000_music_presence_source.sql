-- Identify which Android media app supplied a Mochy-compatible listening card.
-- Lyrics remain device-local and are never stored in this table.
begin;

alter table public.mochy_presence
  add column if not exists source_app text not null default 'Mochy Music'
    check (char_length(source_app) between 1 and 100);

alter table public.mochy_presence
  add column if not exists source_package text not null default 'mochy'
    check (char_length(source_package) between 1 and 128);

commit;
