-- Password registration: username chosen at sign-up (user metadata) and an
-- availability check for the register form. supabase/schema.sql is the source of truth.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare wanted text := nullif(trim(new.raw_user_meta_data->>'username'), '');
begin
  -- Registration passes the chosen username in user metadata. If it's invalid or
  -- was taken in the meantime, create the profile without one: /onboarding asks.
  begin
    insert into profiles (id, is_guest, username) values (new.id, coalesce(new.is_anonymous, false), wanted);
  exception when unique_violation or check_violation then
    insert into profiles (id, is_guest) values (new.id, coalesce(new.is_anonymous, false));
  end;
  return new;
end $$;

-- Client RPC (anon too): is this username free and valid? For the register form.
-- Usernames are public already (profiles is world-readable), so this leaks nothing.
create or replace function username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_username ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from profiles where lower(username) = lower(p_username));
$$;

revoke execute on function username_available(text) from public, anon, authenticated;
grant execute on function username_available(text) to anon, authenticated;
