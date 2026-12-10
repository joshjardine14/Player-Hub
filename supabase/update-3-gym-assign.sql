-- =====================================================================
--  Update 3: goalkeeper GPS + assign gym programmes day by day
--  Run once in Supabase → SQL Editor → New query → Run.
--  (Already included in schema.sql for brand-new setups.)
-- =====================================================================

-- GPS rows can now also be goalkeeper sessions (the "GK Data" sheet).
alter table public.gps drop constraint if exists gps_kind_check;
alter table public.gps add constraint gps_kind_check check (kind in ('train','match','gk'));

create table if not exists public.gym_assign (
  id            uuid primary key default gen_random_uuid(),
  player_id     uuid not null references public.players(id) on delete cascade,
  date          date not null,
  programme_id  uuid not null references public.gym_programmes(id) on delete cascade,
  note          text,
  created_at    timestamptz not null default now(),
  unique (player_id, date, programme_id)
);
create index if not exists gym_assign_date on public.gym_assign(date);

alter table public.gym_assign enable row level security;

drop policy if exists staff_all on public.gym_assign;
create policy staff_all on public.gym_assign for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- A player sees only their own assignments.
drop policy if exists own_read on public.gym_assign;
create policy own_read on public.gym_assign for select to authenticated
  using (player_id = public.my_player_id());

grant select, insert, update, delete on public.gym_assign to authenticated;
