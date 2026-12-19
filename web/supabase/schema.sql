-- Run once in the Supabase SQL editor for the LangLand project.
create table if not exists public.user_sync_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.user_sync_state enable row level security;
revoke all on public.user_sync_state from anon;
grant select, insert, update on public.user_sync_state to authenticated;

drop policy if exists "Users read own sync state" on public.user_sync_state;
create policy "Users read own sync state" on public.user_sync_state
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users create own sync state" on public.user_sync_state;
create policy "Users create own sync state" on public.user_sync_state
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own sync state" on public.user_sync_state;
create policy "Users update own sync state" on public.user_sync_state
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-books', 'private-books', false, 52428800, array['application/epub+zip', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "Users read own book files" on storage.objects;
create policy "Users read own book files" on storage.objects
  for select to authenticated using (
    bucket_id = 'private-books' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users upload own book files" on storage.objects;
create policy "Users upload own book files" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'private-books' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users update own book files" on storage.objects;
create policy "Users update own book files" on storage.objects
  for update to authenticated using (
    bucket_id = 'private-books' and (storage.foldername(name))[1] = (select auth.uid())::text
  ) with check (
    bucket_id = 'private-books' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users delete own book files" on storage.objects;
create policy "Users delete own book files" on storage.objects
  for delete to authenticated using (
    bucket_id = 'private-books' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
