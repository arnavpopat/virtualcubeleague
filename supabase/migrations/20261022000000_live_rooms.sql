-- Phase 6: live rooms. Heartbeats (server-verifiable disconnects), host format
-- changes, idempotent rematch. supabase/schema.sql is the source of truth.
alter table rooms add column rematch_code text;
alter table room_players add column last_seen_at timestamptz not null default now();

-- Internal: a fresh 6-char room code from a 31-char alphabet with no 0/O/1/I/L.
create or replace function new_room_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  loop
    b := uuid_send(gen_random_uuid());           -- bytes 0..5 of a v4 UUID are fully random
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = c);
  end loop;
  return c;
end $$;

create or replace function room_create(p_format room_format default 'single')
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text; rid uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'guests cannot create rooms';
  end if;
  if (select count(*) from rooms where host = me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate limited';
  end if;
  c := new_room_code();
  insert into rooms (code, host, format) values (c, me, p_format) returning id into rid;
  insert into room_players (room_id, user_id) values (rid, me);
  return c;
end $$;

create or replace function room_join(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r rooms%rowtype; n int;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into r from rooms where code = upper(p_code) for update;
  if not found or r.status = 'expired' then raise exception 'room not found'; end if;
  if exists (select 1 from room_players where room_id = r.id and user_id = me) then
    update room_players set last_seen_at = now() where room_id = r.id and user_id = me;
    return r.id;
  end if;
  if r.status <> 'lobby' then raise exception 'room closed'; end if;
  select count(*) into n from room_players where room_id = r.id;
  if n >= r.max_players then raise exception 'room full'; end if;
  insert into room_players (room_id, user_id) values (r.id, me);
  update rooms set last_activity_at = now() where id = r.id;
  return r.id;
end $$;

create or replace function room_ready(p_code text, p_ready boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); rid uuid; all_ready boolean;
begin
  select id into rid from rooms where code = upper(p_code) and status = 'lobby';
  if rid is null then raise exception 'room not in lobby'; end if;
  update room_players set ready = p_ready, last_seen_at = now() where room_id = rid and user_id = me;
  if not found then raise exception 'not a member'; end if;
  update rooms set last_activity_at = now() where id = rid;
  select count(*) >= 2 and bool_and(ready) into all_ready from room_players where room_id = rid;
  return coalesce(all_ready, false);
end $$;

-- Client RPC: "I'm still here." Sent every ~10s during a round; /api/room/forfeit only
-- DNFs a player whose last heartbeat is over 30s old (the server can't read Presence).
create or replace function room_heartbeat(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update room_players rp set last_seen_at = now()
    from rooms r where r.id = rp.room_id and r.code = upper(p_code) and rp.user_id = auth.uid();
  if not found then raise exception 'not a member'; end if;
end $$;

-- Client RPC: the host picks the format in the lobby, before the first round. Resets ready.
create or replace function room_set_format(p_code text, p_format room_format) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype;
begin
  select * into r from rooms where code = upper(p_code) for update;
  if not found then raise exception 'room not found'; end if;
  if r.host is distinct from auth.uid() then raise exception 'only the host can change the format'; end if;
  if r.status <> 'lobby' or exists (select 1 from room_rounds where room_id = r.id) then
    raise exception 'format is locked once the match starts';
  end if;
  update rooms set format = p_format, last_activity_at = now() where id = r.id;
  update room_players set ready = false where room_id = r.id;
end $$;

-- Server only (POST /api/room/rematch): new room, same players and format. Idempotent:
-- both players clicking Rematch land in the same new room.
create or replace function room_rematch(p_code text, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype; c text; nid uuid;
begin
  select * into r from rooms where code = upper(p_code) for update;
  if not found then raise exception 'room not found'; end if;
  if not exists (select 1 from room_players where room_id = r.id and user_id = p_user) then
    raise exception 'not a member';
  end if;
  if r.status <> 'finished' then raise exception 'match not finished'; end if;
  if r.rematch_code is not null then return r.rematch_code; end if;
  c := new_room_code();
  insert into rooms (code, host, format, puzzle, max_players) values (c, p_user, r.format, r.puzzle, r.max_players)
  returning id into nid;
  insert into room_players (room_id, user_id) select nid, user_id from room_players where room_id = r.id;
  update rooms set rematch_code = c where id = r.id;
  return c;
end $$;

-- New functions start with Supabase's default EXECUTE grants; lock them down.
revoke execute on function new_room_code(), room_heartbeat(text), room_set_format(text, room_format),
  room_rematch(text, uuid) from public, anon, authenticated;
grant execute on function room_heartbeat(text), room_set_format(text, room_format) to authenticated;
grant execute on function room_rematch(text, uuid) to service_role;
