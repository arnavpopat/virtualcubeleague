-- Phase 15: challenge links (new_docs/SPEC_2.md § 11.2). supabase/schema.sql is the source of truth.
-- "Beat my time on this scramble": a link from a finished solve whose scramble can no longer
-- affect a competition. Unrated. Merged into the live solve_submit (a challenge branch; same
-- inspection enforcement; challenge solves don't count toward best single) and ranked_enqueue
-- (a scramble shared through a challenge is public, so it's never a ghost).

-- Challenge links (new_docs/SPEC_2.md § 11.2): "beat my time on this scramble". Unrated. The
-- scramble is never client-readable; challenge_info / challenge_results are the public view.
create table challenges (
  id              uuid primary key default gen_random_uuid(),
  code            text unique not null,
  creator         uuid not null references profiles(id) on delete cascade,
  source_solve_id uuid not null references solves(id) on delete cascade,
  puzzle          puzzle_t not null default '333',
  scramble        text not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '30 days'
);
create index challenges_scramble on challenges (scramble);
create index challenges_creator on challenges (creator, created_at desc);
create index challenges_source on challenges (source_solve_id);   -- RLS + cascade

alter table participants add column challenge_id uuid references challenges(id) on delete cascade;
alter table participants drop constraint participants_context_check;
alter table participants add constraint participants_context_check
  check (num_nonnulls(match_id, room_round_id, daily_event_id, challenge_id) = 1
         and ((daily_event_id is null) = (attempt_idx is null)));
alter table solves add column challenge_id uuid references challenges(id) on delete cascade;
alter table solves drop constraint solves_mode_check;
alter table solves add constraint solves_mode_check check (mode in ('solo', 'ranked', 'live', 'daily', 'challenge'));
create unique index participants_challenge_user on participants (challenge_id, user_id) where challenge_id is not null;
create index solves_challenge on solves (challenge_id) where challenge_id is not null;

alter table challenges enable row level security;
revoke all on challenges from anon, authenticated;
grant select (challenge_id) on solves to authenticated;

-- Is the caller the creator of, or a finisher in, this challenge? (Used in RLS.)
create or replace function can_see_challenge(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges where id = p_challenge and creator = auth.uid())
      or exists (select 1 from participants where challenge_id = p_challenge
                  and user_id = auth.uid() and finished_at is not null);
$$;

-- Is this solve the source of a challenge the caller can see? (Used in RLS.)
create or replace function challenge_source_visible(p_solve uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges c where c.source_solve_id = p_solve and can_see_challenge(c.id));
$$;

-- Challenge: its attempts and its source solve, for the creator and for anyone who finished it.
create policy solves_read_challenge on solves for select using (
  (challenge_id is not null and can_see_challenge(challenge_id))
  or challenge_source_visible(id));

create or replace function solve_submit(
  p_participant uuid, p_dnf boolean, p_time_ms int, p_qtm int, p_htm int,
  p_inspection_ms int, p_moves jsonb, p_flags text[]
) returns uuid language plpgsql security definer set search_path = public as $$
declare p participants%rowtype; sv uuid; scr text; puz puzzle_t; md text;
begin
  select * into p from participants where id = p_participant for update;
  if not found then raise exception 'no participant'; end if;
  if p.finished_at is not null then raise exception 'already submitted'; end if;

  if not p_dnf and now() > p.deadline_at then          -- late submissions count as DNF
    p_dnf := true; p_time_ms := null; p_flags := array_append(coalesce(p_flags, '{}'), 'LATE');
  end if;
  -- Inspection is enforced here, never trusted from the client: reveal (started_at) to submit,
  -- minus the solve itself, may not exceed 15s inspection + 5s slack for network / cold starts.
  if not p_dnf and extract(epoch from (now() - p.started_at)) * 1000 - p_time_ms > 15000 + 5000 then
    p_dnf := true; p_flags := array_append(coalesce(p_flags, '{}'), 'INSPECTION');
  end if;
  if p_dnf then p_time_ms := null; end if;

  if p.match_id is not null then
    select scramble, puzzle into scr, puz from matches where id = p.match_id;
    md := 'ranked';
  elsif p.room_round_id is not null then
    select rr.scramble, r.puzzle into scr, puz
      from room_rounds rr join rooms r on r.id = rr.room_id where rr.id = p.room_round_id;
    md := 'live';
  elsif p.daily_event_id is not null then
    select scrambles[p.attempt_idx + 1], puzzle into scr, puz from daily_events where id = p.daily_event_id;
    md := 'daily';
  else
    select scramble, puzzle into scr, puz from challenges where id = p.challenge_id;
    md := 'challenge';
  end if;

  insert into solves (participant_id, match_id, room_round_id, daily_event_id, attempt_idx, challenge_id, user_id,
                      puzzle, scramble, dnf, time_ms, qtm, htm, tps, inspection_ms, moves, flags, mode)
  values (p.id, p.match_id, p.room_round_id, p.daily_event_id, p.attempt_idx, p.challenge_id, p.user_id,
          puz, scr, p_dnf, p_time_ms,
          coalesce(p_qtm, 0), coalesce(p_htm, 0),
          case when p_dnf or coalesce(p_time_ms, 0) = 0 then null else p_qtm / (p_time_ms / 1000.0) end,
          p_inspection_ms, coalesce(p_moves, '[]'::jsonb), coalesce(p_flags, '{}'), md)
  returning id into sv;

  update participants set finished_at = now() where id = p.id;

  if p.match_id is not null then perform resolve_match_if_ready(p.match_id);
  elsif p.room_round_id is not null then perform resolve_round_if_ready(p.room_round_id); end if;
  -- After resolving: resolution locks both profiles in id order, so touching our own profile
  -- first would reintroduce the deadlock.
  if not p_dnf and p.challenge_id is null then          -- challenge solves don't count toward best single
    update profiles set best_single_ms = least(coalesce(best_single_ms, p_time_ms), p_time_ms) where id = p.user_id;
  end if;
  return sv;
end $$;

create or replace function ranked_enqueue(p_puzzle puzzle_t default '333')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  my_rating double precision;
  last_opp uuid;
  m_id uuid;
  s_id bigint; s_text text;
  g_solve uuid; g_scr text; g_rating double precision; g_rd double precision;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'guests cannot play ranked';
  end if;
  perform pg_advisory_xact_lock(hashtext('enqueue:' || me::text));   -- no double-click races

  -- Idempotent: return a match I'm in but haven't finished.
  select m.id into m_id from matches m
   where m.status in ('open', 'both_claimed') and (m.player_a = me or m.player_b = me)
     and not exists (select 1 from participants p
                      where p.match_id = m.id and p.user_id = me and p.finished_at is not null)
   order by m.created_at limit 1;
  if m_id is not null then return m_id; end if;

  select rating into my_rating from profiles where id = me;
  select case when m.player_a = me then m.player_b else m.player_a end into last_opp
    from matches m where (m.player_a = me or m.player_b = me) and m.status = 'resolved'
                     and not m.resolved_vs_ghost
   order by m.resolved_at desc limit 1;

  -- Claim an open match whose creator has pressed Start. The creator may be mid-solve,
  -- finished, or DNF (abandoned); the claimer can't tell and sees the result afterwards.
  -- Abandoning therefore costs rating, like in online chess.
  select m.id into m_id from matches m
   where m.puzzle = p_puzzle and m.status = 'open' and m.player_a <> me
     and (last_opp is null or m.player_a <> last_opp)
     and exists (select 1 from participants p where p.match_id = m.id and p.user_id = m.player_a)
     and abs(m.rating_a - my_rating) <=
         least(600, 100 + 50 * floor(extract(epoch from (now() - m.created_at)) / 600))
     and not exists (select 1 from solves sv where sv.user_id = me and sv.scramble = m.scramble)
   order by abs(m.rating_a - my_rating), m.created_at
   limit 1
   for update of m skip locked;

  if m_id is not null then
    update matches set player_b = me, rating_b = my_rating, status = 'both_claimed', claimed_at = now()
     where id = m_id;
    return m_id;
  end if;

  -- No real opponent: a ghost (new_docs/SPEC_2.md § 12). Reuse the scramble of a recently
  -- resolved match with a clean, rated solve by someone near my rating. I see an instant,
  -- unrated comparison after submitting; the match stays open for a real claimer, and if
  -- nobody claims it in 24h it resolves rated, one-sided, against the ghost (housekeeping).
  select s.id, m.scramble, rh.rating_before, rh.rd_after into g_solve, g_scr, g_rating, g_rd
    from solves s
    join matches m on m.id = s.match_id and m.status = 'resolved' and m.puzzle = p_puzzle
    join rating_history rh on rh.match_id = m.id and rh.user_id = s.user_id
   where s.user_id <> me and s.user_id <> '00000000-0000-0000-0000-000000000000'  -- deleted player
     and (last_opp is null or s.user_id <> last_opp)
     and not s.dnf and cardinality(s.flags) = 0
     and m.resolved_at > now() - interval '90 days'
     and abs(rh.rating_before - my_rating) <= 200
     and not exists (select 1 from solves x where x.user_id = me and x.scramble = m.scramble)
     and not exists (select 1 from matches lm where lm.scramble = m.scramble
                      and lm.status in ('open', 'both_claimed'))          -- one live match per scramble
     and not exists (select 1 from challenges ch where ch.scramble = m.scramble)  -- public through a challenge link
   order by abs(rh.rating_before - my_rating), m.resolved_at desc
   limit 1;
  if g_solve is not null then
    begin
      insert into matches (puzzle, scramble, player_a, rating_a, ghost_solve_id, ghost_rating, ghost_rd)
      values (p_puzzle, g_scr, me, my_rating, g_solve, g_rating, g_rd)
      returning id into m_id;
      return m_id;
    exception when unique_violation then
      null;  -- someone took this scramble a moment ago (matches_live_scramble): use the pool
    end;
  end if;

  -- Otherwise create a new match from the pool.
  select id, scramble into s_id, s_text from scrambles
   where puzzle = p_puzzle and not used order by id limit 1 for update skip locked;
  if s_id is null then raise exception 'scramble pool empty'; end if;
  update scrambles set used = true where id = s_id;

  insert into matches (puzzle, scramble, player_a, rating_a) values (p_puzzle, s_text, me, my_rating)
  returning id into m_id;
  return m_id;
end $$;

-- Client RPC: a challenge link for one of my finished solves. Only scrambles that can't
-- affect a competition any more: solo, other challenges, resolved ranked matches, resolved
-- live rounds, past days' daily solves. Never a DNF. Returns the 8-character code.
create or replace function challenge_create(p_solve uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); s solves%rowtype; ok boolean;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  select * into s from solves where id = p_solve;
  if not found or s.user_id is distinct from me then raise exception 'not your solve'; end if;
  if s.dnf then raise exception 'cannot challenge with a DNF'; end if;
  ok := case s.mode
    when 'solo'      then true
    when 'challenge' then true
    when 'ranked'    then exists (select 1 from matches where id = s.match_id and status = 'resolved')
    when 'live'      then exists (select 1 from room_rounds where id = s.room_round_id and resolved_at is not null)
    when 'daily'     then exists (select 1 from daily_events where id = s.daily_event_id and ends_at <= now())
    else false end;
  if not ok then raise exception 'scramble still in play'; end if;
  -- The same solve again: hand back its link.
  select code into c from challenges where source_solve_id = s.id and creator = me and expires_at > now()
   order by created_at desc limit 1;
  if c is not null then return c; end if;
  if (select count(*) from challenges where creator = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate limited';
  end if;
  loop
    b := uuid_send(gen_random_uuid()); c := '';
    for i in 0..7 loop c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1); end loop;
    exit when not exists (select 1 from challenges where code = c);
  end loop;
  insert into challenges (code, creator, source_solve_id, puzzle, scramble)
  values (c, me, s.id, s.puzzle, s.scramble);
  return c;
end $$;

-- Public RPC: what a challenge landing page shows (logged out too). Never the scramble.
create or replace function challenge_info(p_code text)
returns table (challenge_id uuid, creator_id uuid, creator_username text, creator_time_ms int, puzzle puzzle_t,
               expires_at timestamptz, attempts bigint, expired boolean, source_solve_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.creator, p.username, s.time_ms, c.puzzle, c.expires_at,
         (select count(*) from participants pa where pa.challenge_id = c.id and pa.finished_at is not null),
         c.expires_at <= now(), c.source_solve_id
    from challenges c join profiles p on p.id = c.creator join solves s on s.id = c.source_solve_id
   where c.code = upper(p_code);
$$;

-- Client RPC (guests too): take a challenge. One attempt per person; not your own; not a
-- scramble you've already seen (solved, or started in another challenge).
create or replace function challenge_start(p_code text)
returns table (participant_id uuid, scramble text, started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c challenges%rowtype; pid uuid; st timestamptz;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into c from challenges where code = upper(p_code);
  if not found then raise exception 'challenge not found'; end if;
  if c.expires_at <= now() then raise exception 'challenge expired'; end if;
  if c.creator = me then raise exception 'cannot take your own challenge'; end if;
  if exists (select 1 from participants where challenge_id = c.id and user_id = me) then
    raise exception 'already attempted';
  end if;
  if exists (select 1 from solves sv where sv.user_id = me and sv.scramble = c.scramble)
     or exists (select 1 from participants pa join challenges c2 on c2.id = pa.challenge_id
                 where pa.user_id = me and c2.scramble = c.scramble) then
    raise exception 'you have already seen this scramble';
  end if;
  insert into participants as pr (challenge_id, user_id) values (c.id, me)
  returning pr.id, pr.started_at into pid, st;
  return query select pid, c.scramble, st;
end $$;

-- Public RPC: a challenge's results, the creator's target time included. Guests show as
-- "Guest 1234", as on daily leaderboards.
create or replace function challenge_results(p_code text)
returns table (rank bigint, user_id uuid, name text, is_guest boolean, time_ms int, dnf boolean, is_creator boolean)
language sql stable security definer set search_path = public as $$
  with c as (select * from challenges where code = upper(p_code)),
  r as (
    select s.user_id, s.time_ms, s.dnf, true as is_creator from solves s, c where s.id = c.source_solve_id
    union all
    select s.user_id, s.time_ms, s.dnf, false from solves s, c where s.challenge_id = c.id
  )
  select rank() over (order by r.dnf, r.time_ms), r.user_id,
         coalesce(p.username, 'Guest ' || (abs(hashtext(p.id::text)) % 9000 + 1000)), p.is_guest,
         r.time_ms, r.dnf, r.is_creator
    from r join profiles p on p.id = r.user_id
   order by 1, r.is_creator desc;
$$;

revoke execute on function can_see_challenge(uuid), challenge_source_visible(uuid), challenge_create(uuid),
  challenge_info(text), challenge_start(text), challenge_results(text)
  from public, anon, authenticated;
-- Challenge links: landing info and results are public; creating and taking need a session
grant execute on function challenge_info(text), challenge_results(text) to anon, authenticated;
grant execute on function can_see_challenge(uuid), challenge_source_visible(uuid) to anon, authenticated;
grant execute on function challenge_create(uuid), challenge_start(text) to authenticated;
