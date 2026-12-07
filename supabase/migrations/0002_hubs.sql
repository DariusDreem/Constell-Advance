-- Constellation: several centres ("hubs"), each with its own domains around it.
-- Run this once in the Supabase SQL editor, after 0001_init.sql.
-- Domains without a hub stay around the main centre, so existing skies do not move.

create table public.hubs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create index hubs_user_idx on public.hubs (user_id, position);

alter table public.domains add column hub_id uuid;

-- The composite key guarantees a domain only joins a hub of the same user.
-- Deleting a hub sends its domains back to the main centre instead of deleting them.
alter table public.domains
  add constraint domains_hub_fk foreign key (hub_id, user_id)
  references public.hubs (id, user_id) on delete set null (hub_id);

create index domains_hub_idx on public.domains (hub_id);

alter table public.hubs enable row level security;

create policy "own hubs" on public.hubs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.hubs to authenticated;
