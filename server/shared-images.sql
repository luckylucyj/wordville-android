-- Wordville shared data: the same memory images and learning records on every
-- device, signed in or not.
--
-- IMPORTANT: there is no password. Whoever opens the app can see, add and
-- change this data. Nothing is ever erased through the app, though: deleted
-- photos are only marked as deleted, and earlier versions of the records are
-- kept (section 4 shows how to bring them back).
--
-- Apply once to the Wordville Supabase project (SQL Editor). Safe to run again.
-- The private per-account buckets and personal backups are not touched.

-- 1) Shared photo list ---------------------------------------------------------
create table if not exists public.wordville_shared_photos (
 id uuid primary key default gen_random_uuid(),
 word_id text not null check (char_length(word_id) between 1 and 200),
 object_path text not null unique check (object_path ~ '^photos/[0-9a-f-]{36}\.(png|jpg|webp|gif)$'),
 mime_type text not null check (mime_type in ('image/png','image/jpeg','image/webp','image/gif')),
 byte_size integer not null check (byte_size between 1 and 5242880),
 saved_at timestamptz,
 source text not null default '' check (char_length(source) <= 200),
 source_url text not null default '' check (char_length(source_url) <= 2000),
 license text not null default '' check (char_length(license) <= 200),
 author text not null default '' check (char_length(author) <= 200),
 is_primary boolean not null default false,
 origin_id text check (origin_id is null or char_length(origin_id) between 1 and 400),
 created_by uuid default auth.uid() references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
-- checksum: SHA-256 of the file. deleted_at: hidden in the app, kept on the server.
alter table public.wordville_shared_photos add column if not exists checksum text check (checksum is null or checksum ~ '^[0-9a-f]{64}$');
alter table public.wordville_shared_photos add column if not exists deleted_at timestamptz;
create index if not exists wordville_shared_photos_word_idx on public.wordville_shared_photos (word_id);
-- The same image of a word is stored once, even when two devices add it at the same time.
drop index if exists public.wordville_shared_photos_origin_idx;
create unique index if not exists wordville_shared_photos_content_idx
 on public.wordville_shared_photos (word_id, checksum) where checksum is not null;

-- Keeps a runaway device from filling the storage quota.
create or replace function public.wordville_shared_has_room() returns boolean
language sql stable security definer set search_path = '' as $$
 select count(*) < 5000 from public.wordville_shared_photos;
$$;
revoke all on function public.wordville_shared_has_room() from public;
grant execute on function public.wordville_shared_has_room() to anon, authenticated;

alter table public.wordville_shared_photos enable row level security;
revoke all on public.wordville_shared_photos from anon, authenticated;
grant select, insert on public.wordville_shared_photos to anon, authenticated;
-- Deleting and bringing back is the only change the app can make to a photo.
grant update (deleted_at) on public.wordville_shared_photos to anon, authenticated;

-- Rules of the earlier administrator-only version, if it was ever applied.
drop policy if exists "wordville_shared_photos_insert_editor" on public.wordville_shared_photos;
drop policy if exists "wordville_shared_photos_delete_editor" on public.wordville_shared_photos;

drop policy if exists "wordville_shared_photos_read" on public.wordville_shared_photos;
create policy "wordville_shared_photos_read" on public.wordville_shared_photos for select to anon, authenticated
using (true);
drop policy if exists "wordville_shared_photos_insert" on public.wordville_shared_photos;
create policy "wordville_shared_photos_insert" on public.wordville_shared_photos for insert to anon, authenticated
with check (created_by is not distinct from (select auth.uid()) and deleted_at is null and public.wordville_shared_has_room());
drop policy if exists "wordville_shared_photos_hide" on public.wordville_shared_photos;
create policy "wordville_shared_photos_hide" on public.wordville_shared_photos for update to anon, authenticated
using (true) with check (true);

-- 2) Image files ---------------------------------------------------------------
-- Files can be added and read, but not replaced or erased, through the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wordville-shared', 'wordville-shared', false, 5242880,
 array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wordville_shared_objects_insert_editor" on storage.objects;
drop policy if exists "wordville_shared_objects_delete_editor" on storage.objects;
drop policy if exists "wordville_shared_objects_read" on storage.objects;
create policy "wordville_shared_objects_read" on storage.objects for select to anon, authenticated
using (bucket_id = 'wordville-shared');
drop policy if exists "wordville_shared_objects_insert" on storage.objects;
create policy "wordville_shared_objects_insert" on storage.objects for insert to anon, authenticated
with check (
 bucket_id = 'wordville-shared'
 and name ~ '^photos/[0-9a-f-]{36}\.(png|jpg|webp|gif)$'
 and public.wordville_shared_has_room()
);

-- 3) Learning records ----------------------------------------------------------
-- One current document plus its earlier versions. The tables cannot be reached
-- directly; the app uses only the two functions below.
create table if not exists public.wordville_records (
 id smallint primary key default 1 check (id = 1),
 version bigint not null,
 saved_at timestamptz not null default now(),
 doc jsonb not null
);
create table if not exists public.wordville_records_history (
 version bigint primary key,
 saved_at timestamptz not null,
 archived_at timestamptz not null default now(),
 doc jsonb not null
);
alter table public.wordville_records enable row level security;
alter table public.wordville_records_history enable row level security;
revoke all on public.wordville_records from anon, authenticated;
revoke all on public.wordville_records_history from anon, authenticated;

-- "doc" is left out when the caller already has the current version.
create or replace function public.wordville_records_load(known_version bigint default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
 select coalesce(
  (select jsonb_build_object('version', r.version, 'saved_at', r.saved_at,
    'doc', case when r.version = known_version then null else r.doc end)
   from public.wordville_records r where r.id = 1),
  jsonb_build_object('version', 0, 'saved_at', null, 'doc', null));
$$;

-- Saves only when the caller has seen the latest version. Otherwise nothing is
-- written and the latest document is returned, so the app can combine and retry.
create or replace function public.wordville_records_save(expected_version bigint, new_doc jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 latest public.wordville_records%rowtype;
begin
 if new_doc is null or jsonb_typeof(new_doc) is distinct from 'object'
  or jsonb_typeof(new_doc->'learning') is distinct from 'object'
  or jsonb_typeof(new_doc->'entries') is distinct from 'array'
  or jsonb_typeof(new_doc->'events') is distinct from 'array'
  or jsonb_typeof(new_doc->'deleted') is distinct from 'object' then
  raise exception 'invalid records document' using errcode = '22023';
 end if;
 if octet_length(new_doc::text) > 5242880 then
  raise exception 'records document is larger than 5 MB' using errcode = '22023';
 end if;
 perform pg_advisory_xact_lock(hashtext('wordville_records'));
 select * into latest from public.wordville_records where id = 1;
 if coalesce(latest.version, 0) is distinct from expected_version then
  return jsonb_build_object('saved', false, 'version', coalesce(latest.version, 0), 'saved_at', latest.saved_at, 'doc', latest.doc);
 end if;
 if latest.version is null then
  insert into public.wordville_records (id, version, doc) values (1, 1, new_doc) returning * into latest;
 else
  -- An earlier version is kept at most every 10 minutes: the newest 200, plus
  -- the first one of each day for 90 days.
  if not exists (select 1 from public.wordville_records_history h where h.archived_at > now() - interval '10 minutes') then
   insert into public.wordville_records_history (version, saved_at, doc)
   values (latest.version, latest.saved_at, latest.doc) on conflict (version) do nothing;
   delete from public.wordville_records_history h
   where h.version not in (select k.version from public.wordville_records_history k order by k.version desc limit 200)
    and (h.archived_at < now() - interval '90 days'
     or h.version not in (select min(d.version) from public.wordville_records_history d group by (d.archived_at at time zone 'UTC')::date));
  end if;
  update public.wordville_records set version = latest.version + 1, saved_at = now(), doc = new_doc where id = 1 returning * into latest;
 end if;
 return jsonb_build_object('saved', true, 'version', latest.version, 'saved_at', latest.saved_at);
end;
$$;
revoke all on function public.wordville_records_load(bigint) from public;
revoke all on function public.wordville_records_save(bigint, jsonb) from public;
grant execute on function public.wordville_records_load(bigint) to anon, authenticated;
grant execute on function public.wordville_records_save(bigint, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';

-- 4) Bringing something back (run by hand, only when needed) -------------------
-- Remove the two leading dashes on the lines you want to run.
--
-- Photos deleted in the last 7 days:
-- update public.wordville_shared_photos set deleted_at = null where deleted_at > now() - interval '7 days';
--
-- List earlier versions of the records:
-- select version, saved_at, octet_length(doc::text) as bytes from public.wordville_records_history order by version desc;
--
-- Go back to one of them (replace 123 with a version from the list):
-- update public.wordville_records r set version = r.version + 1, saved_at = now(), doc = h.doc
-- from public.wordville_records_history h where r.id = 1 and h.version = 123;
-- Devices combine records, so progress that is still on a device can return.
