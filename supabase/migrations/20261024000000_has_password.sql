-- has_password(): lets Settings and onboarding offer "Set a password" to accounts
-- without one (Google sign-ups). supabase/schema.sql is the source of truth.
-- Client RPC: does the signed-in account have a password? (Google sign-ups don't,
-- until they set one.) Reads auth.users, which clients can't; answers only for
-- the caller.
create or replace function has_password() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = auth.uid();
$$;

revoke execute on function has_password() from public, anon, authenticated;
grant execute on function has_password() to authenticated;
