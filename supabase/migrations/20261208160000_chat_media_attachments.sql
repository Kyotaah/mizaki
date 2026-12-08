-- MIZAKI private chat media attachments (servers + one-to-one DMs)
-- Additive and safe for existing messages. Text-only messages keep an empty attachment array.
-- Chat files are private; Storage read policies resolve access through the parent chat membership.

begin;

-- Existing message records gain metadata for up to eight files. Bytes stay in private Storage.
alter table public.messages
  add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.dm_messages
  add column if not exists attachments jsonb not null default '[]'::jsonb;

alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages drop constraint if exists messages_content_or_attachments_check;
alter table public.messages
  add constraint messages_content_or_attachments_check
  check (
    char_length(btrim(content)) <= 2000
    and (char_length(btrim(content)) > 0 or jsonb_array_length(attachments) > 0)
  );

alter table public.dm_messages drop constraint if exists dm_messages_content_check;
alter table public.dm_messages drop constraint if exists dm_messages_content_or_attachments_check;
alter table public.dm_messages
  add constraint dm_messages_content_or_attachments_check
  check (
    char_length(btrim(content)) <= 2000
    and (char_length(btrim(content)) > 0 or jsonb_array_length(attachments) > 0)
  );

alter table public.messages drop constraint if exists messages_attachments_shape_check;
alter table public.messages
  add constraint messages_attachments_shape_check
  check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 8);

alter table public.dm_messages drop constraint if exists dm_messages_attachments_shape_check;
alter table public.dm_messages
  add constraint dm_messages_attachments_shape_check
  check (jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 8);

-- The trigger performs per-file validation and binds every object path to its sender and chat.
create or replace function public.validate_chat_attachment_metadata(
  p_attachments jsonb,
  p_owner uuid,
  p_scope text,
  p_scope_id uuid
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_item jsonb;
  v_path text;
  v_prefix text;
  v_name text;
  v_mime text;
  v_size bigint;
  v_total bigint := 0;
begin
  if p_attachments is null or jsonb_typeof(p_attachments) <> 'array' then
    raise exception 'Attachments must be a list.' using errcode = '22023';
  end if;

  if jsonb_array_length(p_attachments) > 8 then
    raise exception 'You can attach up to 8 files per message.' using errcode = '22023';
  end if;

  v_prefix := p_owner::text || '/' || p_scope || '/' || p_scope_id::text || '/';

  for v_item in select value from jsonb_array_elements(p_attachments)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Invalid attachment metadata.' using errcode = '22023';
    end if;

    v_path := v_item ->> 'path';
    v_name := v_item ->> 'name';
    v_mime := v_item ->> 'mimeType';

    if coalesce(v_item ->> 'id', '') !~ '^[0-9a-fA-F-]{36}$'
       or v_path is null
       or left(v_path, length(v_prefix)) <> v_prefix
       or substring(v_path from length(v_prefix) + 1) !~ '^[0-9a-fA-F-]{36}\.[a-z0-9]{1,8}$' then
      raise exception 'Attachment path is not valid for this chat.' using errcode = '22023';
    end if;

    if v_name is null or char_length(btrim(v_name)) < 1 or char_length(v_name) > 180
       or v_name ~ '[[:cntrl:]]' then
      raise exception 'Attachment filename is not valid.' using errcode = '22023';
    end if;

    if v_mime is null or v_mime not in (
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'video/mp4', 'video/webm', 'video/quicktime',
      'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm',
      'application/pdf', 'text/plain', 'text/markdown',
      'application/zip',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) then
      raise exception 'That file type is not supported.' using errcode = '22023';
    end if;

    if coalesce(v_item ->> 'size', '') !~ '^[0-9]+$' then
      raise exception 'Attachment size is not valid.' using errcode = '22023';
    end if;

    v_size := (v_item ->> 'size')::bigint;
    if v_size < 1 or v_size > 26214400 then
      raise exception 'Each attachment must be 25 MB or smaller.' using errcode = '22023';
    end if;

    v_total := v_total + v_size;
  end loop;

  if v_total > 52428800 then
    raise exception 'Attachments must total 50 MB or less per message.' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.validate_chat_attachment_metadata(jsonb, uuid, text, uuid) from public, anon, authenticated;

create or replace function public.messages_validate_attachments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.validate_chat_attachment_metadata(new.attachments, new.author_id, 'servers', new.server_id);
  if char_length(btrim(new.content)) = 0 and jsonb_array_length(new.attachments) = 0 then
    raise exception 'Write a message or attach a file.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists messages_validate_attachments on public.messages;
create trigger messages_validate_attachments
  before insert or update on public.messages
  for each row execute function public.messages_validate_attachments();

create or replace function public.dm_messages_validate_attachments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.validate_chat_attachment_metadata(new.attachments, new.author_id, 'dms', new.conversation_id);
  if char_length(btrim(new.content)) = 0 and jsonb_array_length(new.attachments) = 0 then
    raise exception 'Write a message or attach a file.' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists dm_messages_validate_attachments on public.dm_messages;
create trigger dm_messages_validate_attachments
  before insert or update on public.dm_messages
  for each row execute function public.dm_messages_validate_attachments();

-- Column-level privileges: users may add attachment metadata when posting, but cannot edit it later.
grant insert (attachments) on public.messages to authenticated;
grant insert (attachments) on public.dm_messages to authenticated;

-- Private files: maximum 25 MB each. Only the uploader or a member of the parent chat can read.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  false,
  26214400,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm',
    'application/pdf', 'text/plain', 'text/markdown',
    'application/zip',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "MIZAKI chat media upload own" on storage.objects;
create policy "MIZAKI chat media upload own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (
      (
        (storage.foldername(name))[2] = 'servers'
        and exists (
          select 1 from public.servers s
          where s.id::text = (storage.foldername(name))[3]
            and public.is_server_member(s.id)
        )
      )
      or
      (
        (storage.foldername(name))[2] = 'dms'
        and exists (
          select 1 from public.dm_conversations c
          where c.id::text = (storage.foldername(name))[3]
            and public.is_dm_participant(c.id)
        )
      )
    )
  );

drop policy if exists "MIZAKI chat media read own or shared" on storage.objects;
create policy "MIZAKI chat media read own or shared"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.messages m
        where m.attachments @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
          and public.is_server_member(m.server_id)
      )
      or exists (
        select 1 from public.dm_messages m
        where m.attachments @> jsonb_build_array(jsonb_build_object('path', storage.objects.name))
          and public.is_dm_participant(m.conversation_id)
      )
    )
  );

drop policy if exists "MIZAKI chat media delete own" on storage.objects;
create policy "MIZAKI chat media delete own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

commit;
