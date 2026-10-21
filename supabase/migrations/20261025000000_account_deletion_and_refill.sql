-- Self-serve account deletion (placeholder profile + delete_account) and the scramble
-- pool refill cron. supabase/schema.sql is the source of truth.

alter table profiles drop constraint profiles_id_fkey;

-- ===========================================================================
-- Account deletion (docs/SPEC.md § 5; privacy policy "How long we keep data")
-- ===========================================================================
-- Profiles aren't foreign-keyed to auth.users, so one placeholder profile can stand
-- in for deleted accounts in finished matches. These triggers keep them in step.
create or replace function handle_user_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from profiles where id = old.id;
  return old;
end $$;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function handle_user_deleted();

-- The "deleted player" placeholder. No login, no username (so never on leaderboards).
insert into profiles (id, is_guest) values ('00000000-0000-0000-0000-000000000000', false) on conflict (id) do nothing;

-- Server only (POST /api/account/delete). One transaction: cancel unfinished ranked
-- matches; credit finished ranked matches and resolved live rounds to the placeholder
-- (opponents keep their history and ratings); delete everything else, then the login.
create or replace function delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare placeholder constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if p_user = placeholder then raise exception 'cannot delete the placeholder'; end if;
  update matches set status = 'cancelled', resolved_at = now()
   where status in ('open', 'both_claimed') and (player_a = p_user or player_b = p_user);
  update solves set user_id = placeholder, participant_id = null
   where user_id = p_user and (
     match_id in (select id from matches where status = 'resolved')
     or room_round_id in (select id from room_rounds where resolved_at is not null));
  update matches set player_a = placeholder where player_a = p_user;
  update matches set player_b = placeholder where player_b = p_user;
  update matches set winner = placeholder where winner = p_user;
  update room_rounds set winner = placeholder where winner = p_user;
  delete from solves where user_id = p_user;          -- solo history, unfinished solves
  delete from participants where user_id = p_user;
  delete from rating_history where user_id = p_user;
  delete from rooms where host = p_user;              -- cascades their rooms' rounds
  delete from room_players where user_id = p_user;
  delete from profiles where id = p_user;
  delete from auth.users where id = p_user;           -- the login itself (identities, sessions cascade)
end $$;

revoke execute on function delete_account(uuid), handle_user_deleted() from public, anon, authenticated;
grant execute on function delete_account(uuid) to service_role;

-- Scramble pool refill: every 5 min, while fewer than 500 are unused, POST the app's
-- refill route (idempotent on its own). The bearer is the service role key, read from
-- Vault (secret 'service_role_key', created out of band, never in a migration).
select cron.schedule('vcl-scramble-refill', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://virtualcubeleague.com/api/admin/scrambles/refill',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
    body := jsonb_build_object('count', 100),
    timeout_milliseconds := 30000)              -- 100 random-state scrambles take ~5s
  where (select count(*) from public.scrambles where not used) < 500;
$$);
