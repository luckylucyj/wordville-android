-- Wordville shared memory images.
-- Everyone (signed in or not) sees the same images; only accounts listed in
-- public.wordville_editors can add or delete them.
--
-- Apply once to the Wordville Supabase project (SQL Editor). Safe to run again.
-- The private per-account bucket (storage.sql) and the personal backup are not
-- touched by this file.
--
-- After running it, register the administrator account with step 4 below.

-- 1) Administrator (editor) allowlist ----------------------------------------
create table if not exists public.wordville_editors (
 user_id uuid primary key references auth.users(id) on delete cascade,
 added_at timestamptz not null default now()
);
alter table public.wordville_editors enable row level security;
revoke all on public.wordville_editors from anon, authenticated;
grant select on public.wordville_editors to authenticated;
-- An account can only learn whether it is an editor itself. Nobody can add or
-- remove editors through the app: that is done here in the SQL Editor only.
drop policy if exists "wordville_editors_select_self" on public.wordville_editors;
create policy "wordville_editors_select_self" on public.wordville_editors for select to authenticated
using ((select auth.uid()) = user_id);

-- 2) Shared photo list ---------------------------------------------------------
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
create index if not exists wordville_shared_photos_word_idx on public.wordville_shared_photos (word_id);
-- The same device image is never published twice, even from two devices at once.
create unique index if not exists wordville_shared_photos_origin_idx
 on public.wordville_shared_photos (origin_id, byte_size) where origin_id is not null;

alter table public.wordville_shared_photos enable row level security;
revoke all on public.wordville_shared_photos from anon, authenticated;
grant select on public.wordville_shared_photos to anon, authenticated;
grant insert, delete on public.wordville_shared_photos to authenticated;

drop policy if exists "wordville_shared_photos_read" on public.wordville_shared_photos;
create policy "wordville_shared_photos_read" on public.wordville_shared_photos for select to anon, authenticated
using (true);
drop policy if exists "wordville_shared_photos_insert_editor" on public.wordville_shared_photos;
create policy "wordville_shared_photos_insert_editor" on public.wordville_shared_photos for insert to authenticated
with check (
 created_by = (select auth.uid())
 and exists (select 1 from public.wordville_editors e where e.user_id = (select auth.uid()))
);
drop policy if exists "wordville_shared_photos_delete_editor" on public.wordville_shared_photos;
create policy "wordville_shared_photos_delete_editor" on public.wordville_shared_photos for delete to authenticated
using (exists (select 1 from public.wordville_editors e where e.user_id = (select auth.uid())));

-- 3) Image files ---------------------------------------------------------------
-- The bucket stays non-public; the read policy below is what lets every app
-- user, including one who is not signed in, download the images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wordville-shared', 'wordville-shared', false, 5242880,
 array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wordville_shared_objects_read" on storage.objects;
create policy "wordville_shared_objects_read" on storage.objects for select to anon, authenticated
using (bucket_id = 'wordville-shared');
drop policy if exists "wordville_shared_objects_insert_editor" on storage.objects;
create policy "wordville_shared_objects_insert_editor" on storage.objects for insert to authenticated
with check (
 bucket_id = 'wordville-shared'
 and (storage.foldername(name))[1] = 'photos'
 and exists (select 1 from public.wordville_editors e where e.user_id = (select auth.uid()))
);
drop policy if exists "wordville_shared_objects_delete_editor" on storage.objects;
create policy "wordville_shared_objects_delete_editor" on storage.objects for delete to authenticated
using (
 bucket_id = 'wordville-shared'
 and exists (select 1 from public.wordville_editors e where e.user_id = (select auth.uid()))
);

-- 4) Register the administrator account ---------------------------------------
-- Replace the address with the e-mail the administrator uses to sign in to
-- Wordville, remove the two leading dashes on each line, and run it. Repeat for
-- every account that may add or delete shared images.
--
-- insert into public.wordville_editors (user_id)
-- select id from auth.users where email = 'admin@example.com'
-- on conflict (user_id) do nothing;
--
-- Check who can edit:
-- select u.email, e.added_at from public.wordville_editors e join auth.users u on u.id = e.user_id;
--
-- Remove an administrator:
-- delete from public.wordville_editors where user_id = (select id from auth.users where email = 'admin@example.com');
