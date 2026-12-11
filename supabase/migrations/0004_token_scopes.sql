-- Constellation: scopes of the access tokens issued by the API (sky:read, sky:write).
-- Run this once in the Supabase SQL editor, after 0003_hub_positions.sql.
--
-- POST /api/v1/auth/token can issue a token limited to reading (scope=sky:read).
-- The limit is kept here, one row per Supabase session (claim "session_id" of
-- the JWT), so it survives a refresh of the token. The row policies below check
-- it on every table of the sky: a read-only token cannot write, even by calling
-- Supabase directly instead of the API.
--
-- A session without a row has both scopes: the site's sessions, and tokens
-- issued with every scope. Only a restricted token needs a row.

create table public.token_scopes (
  session_id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scopes text[] not null,
  created_at timestamptz not null default now(),
  -- Known scopes only, and always sky:read: PostgreSQL must see a row to update it.
  constraint token_scopes_known check (
    scopes <@ array['sky:read', 'sky:write']::text[] and 'sky:read' = any (scopes)
  )
);

alter table public.token_scopes enable row level security;

-- A session records its own scope, once: no update or delete, so a token
-- cannot widen its scope afterwards (a second insert hits the primary key).
create policy "record own session scopes" on public.token_scopes
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
  );

create policy "read own session scopes" on public.token_scopes
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.token_scopes from anon, authenticated;
grant select, insert on public.token_scopes to authenticated;

-- True when the session of the current JWT has `required`. Called once per
-- statement by the policies (wrapped in a select).
create function public.session_has_scope(required text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (
      select required = any (scopes)
      from public.token_scopes
      where session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    ),
    true
  );
$$;

revoke execute on function public.session_has_scope(text) from public, anon;
grant execute on function public.session_has_scope(text) to authenticated;

-- Each table of the sky: reading needs sky:read, writing needs sky:write.
-- Policies of the same command add up (OR): a row is visible with either.

drop policy "own hubs" on public.hubs;
create policy "own hubs: read" on public.hubs
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:read')));
create policy "own hubs: write" on public.hubs
  for all to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')))
  with check ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')));

drop policy "own domains" on public.domains;
create policy "own domains: read" on public.domains
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:read')));
create policy "own domains: write" on public.domains
  for all to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')))
  with check ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')));

drop policy "own stars" on public.stars;
create policy "own stars: read" on public.stars
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:read')));
create policy "own stars: write" on public.stars
  for all to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')))
  with check ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')));

drop policy "own prerequisites" on public.star_prerequisites;
create policy "own prerequisites: read" on public.star_prerequisites
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:read')));
create policy "own prerequisites: write" on public.star_prerequisites
  for all to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')))
  with check ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')));

drop policy "own sky settings" on public.sky_settings;
create policy "own sky settings: read" on public.sky_settings
  for select to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:read')));
create policy "own sky settings: write" on public.sky_settings
  for all to authenticated
  using ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')))
  with check ((select auth.uid()) = user_id and (select public.session_has_scope('sky:write')));
