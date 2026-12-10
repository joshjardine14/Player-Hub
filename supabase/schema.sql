-- =====================================================================
--  Player App – database schema for Supabase
--  Run this whole file once in Supabase → SQL Editor → New query → Run.
--  Safe to re-run: it drops nothing, and uses IF NOT EXISTS / OR REPLACE.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Who is who ------------------------------------------------

-- Staff: anyone whose (confirmed) login email is in this table can see
-- and edit everything in the app.
create table if not exists public.staff (
  email text primary key check (email = lower(email))
);

-- The squad. Names, numbers and positions are visible to every member
-- (so leaderboards can show names). Login emails are kept separately.
create table if not exists public.players (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  number     int,
  position   text,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- Links a player to the email they log in with. Staff-only.
create table if not exists public.player_logins (
  player_id uuid primary key references public.players(id) on delete cascade,
  email     text not null unique check (email = lower(email))
);

-- ---------- Data ------------------------------------------------------

-- One row per player per day per kind (train / match): the whole-session
-- totals. metrics holds dist, hsr, sprint, acc, dec, vmax, mpm, pl, dur…
create table if not exists public.gps (
  id        uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  date      date not null,
  kind      text not null default 'train' check (kind in ('train','match','gk')),
  md        text,
  title     text,
  metrics   jsonb not null default '{}'::jsonb,
  unique (player_id, date, kind)
);
create index if not exists gps_date_idx on public.gps(date);

create table if not exists public.matches (
  id          uuid primary key default gen_random_uuid(),
  date        date not null unique,
  opponent    text not null,
  competition text,
  venue       text,
  score       text,
  result      text check (result in ('W','D','L') or result is null),
  notes       text
);

-- Weekly schedule, keyed by the Monday of the week. days = 7 entries.
create table if not exists public.schedule (
  week_start date primary key,
  days       jsonb not null default '[]'::jsonb,
  note       text
);

-- Gym programmes. player_id NULL = a squad programme everyone sees.
create table if not exists public.gym_programmes (
  id         uuid primary key default gen_random_uuid(),
  src        text unique,
  player_id  uuid references public.players(id) on delete cascade,
  title      text not null,
  start_date date,
  notes      text,
  days       jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tests (
  id        uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  date      date not null,
  test      text not null,
  metrics   jsonb not null default '{}'::jsonb,
  unique (player_id, date, test)
);

-- Personal nutrition: plans, preferences, supplements, body composition.
create table if not exists public.nutrition (
  id        uuid primary key default gen_random_uuid(),
  src       text unique,
  player_id uuid not null references public.players(id) on delete cascade,
  date      date,
  kind      text not null default 'note',
  title     text,
  data      jsonb not null default '{}'::jsonb
);

-- Weekly report comments. player_id NULL = a message to the whole squad.
create table if not exists public.reports (
  id         uuid primary key default gen_random_uuid(),
  player_id  uuid references public.players(id) on delete cascade,
  week_start date not null,
  body       text not null default '',
  unique nulls not distinct (player_id, week_start)
);

-- ---------- Helper functions (used by the security rules) -------------

create or replace function public.my_email() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where email = public.my_email())
$$;

create or replace function public.my_player_id() returns uuid
language sql stable security definer set search_path = public as $$
  select player_id from public.player_logins where email = public.my_email()
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or public.my_player_id() is not null
$$;

-- What the app asks on login: am I staff, and which player am I?
create or replace function public.whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('staff', public.is_staff(), 'player_id', public.my_player_id())
$$;

-- ---------- Table access for logged-in users --------------------------
-- Newer Supabase projects don't grant this automatically. Logged-out
-- visitors (anon) get nothing. The row-level security below still decides
-- exactly which rows each logged-in person can read or change.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.staff, public.players, public.player_logins, public.gps, public.matches,
  public.schedule, public.gym_programmes, public.tests, public.nutrition, public.reports
  to authenticated;
grant execute on function public.my_email(), public.is_staff(), public.my_player_id(),
  public.is_member(), public.whoami() to authenticated;

-- ---------- Row-level security ----------------------------------------
-- Players can only READ. Only staff can write. Anyone signed in whose
-- email is not on the staff list or a player's login sees nothing.

alter table public.staff          enable row level security;
alter table public.players        enable row level security;
alter table public.player_logins  enable row level security;
alter table public.gps            enable row level security;
alter table public.matches        enable row level security;
alter table public.schedule       enable row level security;
alter table public.gym_programmes enable row level security;
alter table public.tests          enable row level security;
alter table public.nutrition      enable row level security;
alter table public.reports        enable row level security;

do $$
declare t text;
begin
  -- staff can do everything everywhere
  foreach t in array array['staff','players','player_logins','gps','matches','schedule',
                           'gym_programmes','tests','nutrition','reports'] loop
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy staff_all on public.%I for all to authenticated
                    using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

-- Squad-wide data every member can read
drop policy if exists member_read on public.players;
create policy member_read on public.players for select to authenticated using (public.is_member());
drop policy if exists member_read on public.gps;
create policy member_read on public.gps for select to authenticated using (public.is_member());
drop policy if exists member_read on public.matches;
create policy member_read on public.matches for select to authenticated using (public.is_member());
drop policy if exists member_read on public.schedule;
create policy member_read on public.schedule for select to authenticated using (public.is_member());

-- Personal data: a player reads only their own rows
drop policy if exists own_read on public.tests;
create policy own_read on public.tests for select to authenticated
  using (player_id = public.my_player_id());
drop policy if exists own_read on public.nutrition;
create policy own_read on public.nutrition for select to authenticated
  using (player_id = public.my_player_id());

-- Own rows + squad-wide rows (player_id is null)
drop policy if exists own_or_squad_read on public.gym_programmes;
create policy own_or_squad_read on public.gym_programmes for select to authenticated
  using (player_id = public.my_player_id() or (player_id is null and public.is_member()));
drop policy if exists own_or_squad_read on public.reports;
create policy own_or_squad_read on public.reports for select to authenticated
  using (player_id = public.my_player_id() or (player_id is null and public.is_member()));

-- ---------- Images + gym library (update 2) ---------------------------
alter table public.players add column if not exists photo text;
alter table public.gym_programmes add column if not exists kind text not null default 'gym';
insert into storage.buckets (id, name, public) values ('media', 'media', true)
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

-- ---------- Daily gym assignments (update 3) --------------------------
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
drop policy if exists own_read on public.gym_assign;
create policy own_read on public.gym_assign for select to authenticated
  using (player_id = public.my_player_id());
grant select, insert, update, delete on public.gym_assign to authenticated;

-- ---------- First staff member ----------------------------------------
-- Replace the email below with the one YOU will log in with, then run
-- this line (only needed once; add more staff from the app afterwards).
-- insert into public.staff(email) values (lower('you@yourclub.com')) on conflict do nothing;
