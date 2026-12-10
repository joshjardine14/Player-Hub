-- =====================================================================
--  Update 2: photos, crest, opponent badges, gym programme library
--  Run once in Supabase → SQL Editor → New query → Run.
--  (Already included in schema.sql for brand-new setups.)
-- =====================================================================

-- Player photo (path inside the "media" storage bucket)
alter table public.players add column if not exists photo text;

-- Programme type: 'gym' or 'activation'
alter table public.gym_programmes add column if not exists kind text not null default 'gym';

-- Storage bucket for images. Public = images load fast without logins;
-- only staff can upload, change or delete them.
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do update set public = true;

drop policy if exists "media staff insert" on storage.objects;
create policy "media staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_staff());
drop policy if exists "media staff update" on storage.objects;
create policy "media staff update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_staff()) with check (bucket_id = 'media' and public.is_staff());
drop policy if exists "media staff delete" on storage.objects;
create policy "media staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_staff());
drop policy if exists "media member list" on storage.objects;
create policy "media member list" on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.is_member());
