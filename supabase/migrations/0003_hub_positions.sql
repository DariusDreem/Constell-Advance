-- Constellation: centres placed by hand in the sky.
-- Run this once in the Supabase SQL editor, after 0002_hubs.sql.
-- While every position is empty, the constellations are arranged automatically.

alter table public.hubs
  add column x double precision,
  add column y double precision,
  add constraint hubs_position_pair check ((x is null) = (y is null));

-- The main centre has no row in hubs: its position is kept here, one row per user.
create table public.sky_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  main_x double precision,
  main_y double precision,
  check ((main_x is null) = (main_y is null))
);

alter table public.sky_settings enable row level security;

create policy "own sky settings" on public.sky_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.sky_settings to authenticated;
