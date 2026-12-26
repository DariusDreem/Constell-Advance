-- Constellation: lets a signed-in user delete their own account.
-- Run this once in the Supabase SQL editor, after 0004_token_scopes.sql.
--
-- The site only has the public key of Supabase: it acts as the signed-in user,
-- who has no right on auth.users. This function runs with the rights of its
-- owner (security definer), so what it may do is kept as narrow as possible:
-- - it takes no parameter: the account is the one of the JWT (auth.uid()), and
--   nothing in the call can name another one;
-- - it needs sky:write: a read-only token (migration 0004) cannot use it;
-- - only signed-in users may call it;
-- - its search_path is empty: every name below says its schema.
--
-- Deleting the row of auth.users deletes the rest: every table of the sky and
-- token_scopes reference it with "on delete cascade" (migrations 0001 to 0004),
-- as do the sessions and refresh tokens of Supabase Auth.

create function public.delete_account()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not public.session_has_scope('sky:write') then
    raise exception 'This session cannot write' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
