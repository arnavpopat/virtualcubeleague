-- Phase 14: Daily Scramble + Daily Comp (new_docs/SPEC_2.md § 9-10). supabase/schema.sql is the
-- source of truth. Housekeeping creates each UTC day's events ahead of time from the ranked
-- scramble pool (1 + 5 scrambles a day). Merged into the live solve_submit (a daily branch;
-- inspection enforcement applies unchanged) and housekeeping (creates the events).

create type daily_kind   as enum ('scramble', 'comp');   -- scramble: 1 solve, anyone; comp: Ao5, accounts

-- Daily Scramble / Daily Comp (new_docs/SPEC_2.md § 9-10): one event per kind per UTC day,
-- created ahead of time by housekeeping. Scrambles are never client-readable.
create table daily_events (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,                              -- UTC day
  kind       daily_kind not null,
  number     int not null,                               -- "VCL Daily Scramble #142"
  puzzle     puzzle_t not null default '333',
  scrambles  text[] not null check (cardinality(scrambles) in (1, 5)),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  unique (day, kind),
  unique (kind, number)
);

-- Results an admin removed from a daily leaderboard (suspected leak / cheating). The solves stay.
create table daily_removals (
  event_id   uuid not null references daily_events(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  removed_by uuid references profiles(id) on delete set null,
  reason     text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table participants
  add column daily_event_id uuid references daily_events(id) on delete cascade,
  add column attempt_idx    smallint check (attempt_idx between 0 and 4);
alter table participants drop constraint participants_check;
alter table participants add constraint participants_context_check
  check (num_nonnulls(match_id, room_round_id, daily_event_id) = 1
         and ((daily_event_id is null) = (attempt_idx is null)));

alter table solves
  add column daily_event_id uuid references daily_events(id) on delete cascade,
  add column attempt_idx    smallint;
alter table solves drop constraint solves_mode_check;
alter table solves add constraint solves_mode_check check (mode in ('solo', 'ranked', 'live', 'daily'));

create unique index participants_daily_user on participants (daily_event_id, user_id, attempt_idx)
  where daily_event_id is not null;
create index solves_daily on solves (daily_event_id) where daily_event_id is not null;

alter table daily_events   enable row level security;
alter table daily_removals enable row level security;
revoke all on daily_events, daily_removals from anon, authenticated;
-- daily events: public metadata, never the scrambles; removals: server only
grant select (id, day, kind, number, puzzle, starts_at, ends_at) on daily_events to anon, authenticated;
create policy daily_events_read on daily_events for select using (true);
grant select (daily_event_id, attempt_idx) on solves to authenticated;

-- WCA average of 5: drop best and worst, mean of the middle 3. NULL entries are DNFs;
-- 2+ DNFs -> NULL (a DNF average).
create or replace function wca_ao5(times int[]) returns int
language sql immutable as $$
  select case
    when cardinality(times) <> 5 then null
    when (select count(*) from unnest(times) t where t is null) >= 2 then null
    else (select round(avg(t))::int
            from (select t from unnest(times) t order by t nulls last offset 1 limit 3) mid)
  end;
$$;

-- Take n unused scrambles from the pool (null if there aren't enough).
create or replace function take_scrambles(p_puzzle puzzle_t, n int) returns text[]
language plpgsql security definer set search_path = public as $$
declare arr text[];
begin
  if (select count(*) from scrambles where puzzle = p_puzzle and not used) < n then return null; end if;
  with picked as (
    select id from scrambles where puzzle = p_puzzle and not used
     order by id limit n for update skip locked
  ), upd as (
    update scrambles s set used = true from picked where s.id = picked.id returning s.id, s.scramble
  )
  select array_agg(scramble order by id) into arr from upd;
  return arr;
end $$;

-- Has the caller finished every attempt of this daily event? (Used in RLS.)
create or replace function daily_done(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select count(*) from participants
                    where daily_event_id = p_event and user_id = auth.uid() and finished_at is not null)
                  >= (select cardinality(scrambles) from daily_events where id = p_event), false);
$$;

-- Daily: others' solves once you've finished all your attempts, or once the day is over.
create policy solves_read_daily on solves for select using (
  daily_event_id is not null and (
    daily_done(daily_event_id)
    or exists (select 1 from daily_events e where e.id = solves.daily_event_id and e.ends_at <= now())));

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
  else
    select scrambles[p.attempt_idx + 1], puzzle into scr, puz from daily_events where id = p.daily_event_id;
    md := 'daily';
  end if;

  insert into solves (participant_id, match_id, room_round_id, daily_event_id, attempt_idx, user_id, puzzle,
                      scramble, dnf, time_ms, qtm, htm, tps, inspection_ms, moves, flags, mode)
  values (p.id, p.match_id, p.room_round_id, p.daily_event_id, p.attempt_idx, p.user_id, puz, scr, p_dnf, p_time_ms,
          coalesce(p_qtm, 0), coalesce(p_htm, 0),
          case when p_dnf or coalesce(p_time_ms, 0) = 0 then null else p_qtm / (p_time_ms / 1000.0) end,
          p_inspection_ms, coalesce(p_moves, '[]'::jsonb), coalesce(p_flags, '{}'), md)
  returning id into sv;

  update participants set finished_at = now() where id = p.id;

  if p.match_id is not null then perform resolve_match_if_ready(p.match_id);
  elsif p.room_round_id is not null then perform resolve_round_if_ready(p.room_round_id); end if;
  -- After resolving: resolution locks both profiles in id order, so touching our own profile
  -- first would reintroduce the deadlock.
  if not p_dnf then
    update profiles set best_single_ms = least(coalesce(best_single_ms, p_time_ms), p_time_ms) where id = p.user_id;
  end if;
  return sv;
end $$;

-- Create today's and tomorrow's events if missing (housekeeping, every minute; retries
-- until the scramble pool can supply them).
create or replace function ensure_daily_events() returns void
language plpgsql security definer set search_path = public as $$
declare d date; k daily_kind; n int; arr text[];
begin
  for d in select (now() at time zone 'utc')::date + i from generate_series(0, 1) i loop
    foreach k in array enum_range(null::daily_kind) loop
      continue when exists (select 1 from daily_events where day = d and kind = k);
      n := case k when 'comp' then 5 else 1 end;
      arr := take_scrambles('333', n);
      continue when arr is null;
      insert into daily_events (day, kind, number, scrambles, starts_at, ends_at)
      values (d, k, coalesce((select max(number) from daily_events where kind = k), 0) + 1, arr,
              d::timestamp at time zone 'utc', (d + 1)::timestamp at time zone 'utc')
      on conflict do nothing;
    end loop;
  end loop;
end $$;

-- Client RPC: start your next attempt of today's event. An unfinished earlier attempt (refresh,
-- closed tab) is recorded as DNF first; clients flush pending submissions before calling this.
-- The Daily Comp needs an account; the Daily Scramble works for guests (anonymous auth).
create or replace function daily_start(p_kind daily_kind)
returns table (participant_id uuid, scramble text, attempt_idx int, started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); e daily_events%rowtype; n int; stale uuid; pid uuid; st timestamptz;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_kind = 'comp' and coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'sign in to play the daily comp';
  end if;
  select * into e from daily_events d where d.kind = p_kind and now() >= d.starts_at and now() < d.ends_at;
  if not found then raise exception 'no event today'; end if;
  perform pg_advisory_xact_lock(hashtext('daily:' || me::text || e.id::text));

  for stale in select p.id from participants p
                where p.daily_event_id = e.id and p.user_id = me and p.finished_at is null loop
    perform solve_submit(stale, true, null, 0, 0, null, '[]'::jsonb, array['ABANDONED']);
  end loop;

  select count(*) into n from participants p where p.daily_event_id = e.id and p.user_id = me;
  if n >= cardinality(e.scrambles) then raise exception 'already completed'; end if;

  insert into participants as pr (daily_event_id, attempt_idx, user_id, deadline_at)
  values (e.id, n, me, least(now() + interval '10 minutes', e.ends_at))
  returning pr.id, pr.started_at into pid, st;
  return query select pid, e.scrambles[n + 1], n, st;
end $$;

-- Public RPC: a day's leaderboard (default today). Ranks complete averages first, then DNF
-- averages, then incomplete; ties by best single. Per-solve times only once the caller has
-- finished all attempts, or the day is over. Guests show as "Guest 1234" (stable per account).
create or replace function daily_leaderboard(p_kind daily_kind, p_day date default null, p_limit int default 100)
returns table (rank bigint, user_id uuid, name text, is_guest boolean, attempts int,
               ao5_ms int, best_ms int, dnfs int, complete boolean, times int[])
language sql stable security definer set search_path = public as $$
  with e as (
    select * from daily_events where kind = p_kind and day = coalesce(p_day, (now() at time zone 'utc')::date)
  ), r as (
    select s.user_id, count(*)::int as attempts,
           array_agg(case when s.dnf then null else s.time_ms end order by s.attempt_idx) as times,
           min(s.time_ms) filter (where not s.dnf) as best_ms,
           (count(*) filter (where s.dnf))::int as dnfs
      from solves s join e on s.daily_event_id = e.id
     where not exists (select 1 from daily_removals x where x.event_id = e.id and x.user_id = s.user_id)
     group by s.user_id
  ), c as (
    select r.*, r.attempts = (select cardinality(scrambles) from e) as complete,
           case when (select cardinality(scrambles) from e) = 5 and r.attempts = 5 then wca_ao5(r.times) end as ao5_ms
      from r
  )
  select rank() over (order by c.complete desc, (c.ao5_ms is null), c.ao5_ms, c.best_ms nulls last),
         c.user_id, coalesce(p.username, 'Guest ' || (abs(hashtext(p.id::text)) % 9000 + 1000)), p.is_guest,
         c.attempts, c.ao5_ms, c.best_ms, c.dnfs, c.complete,
         case when daily_done((select id from e)) or (select ends_at from e) <= now() then c.times end
    from c join profiles p on p.id = c.user_id
   order by 1, c.user_id
   limit p_limit;
$$;

-- Client RPC: the caller's rank and the field size (for "Top 18%" share text).
create or replace function daily_my_rank(p_kind daily_kind, p_day date default null)
returns table (rank bigint, total bigint)
language sql stable security definer set search_path = public as $$
  select (select l.rank from daily_leaderboard(p_kind, p_day, 1000000) l where l.user_id = auth.uid()),
         (select count(*) from daily_leaderboard(p_kind, p_day, 1000000));
$$;

-- Public RPC: consecutive UTC days with a completed (not removed) event of this kind, counting
-- back from today, or from yesterday while today's isn't done yet. Shows on profiles.
create or replace function daily_streak(p_user uuid, p_kind daily_kind) returns int
language sql stable security definer set search_path = public as $$
  with done as (
    select e.day from daily_events e
     where e.kind = p_kind
       and (select count(*) from solves s where s.daily_event_id = e.id and s.user_id = p_user) = cardinality(e.scrambles)
       and not exists (select 1 from daily_removals x where x.event_id = e.id and x.user_id = p_user)
  ), anchor as (
    select case when exists (select 1 from done where day = (now() at time zone 'utc')::date)
                then (now() at time zone 'utc')::date
                else (now() at time zone 'utc')::date - 1 end as a
  )
  select count(*)::int from (
    select day, row_number() over (order by day desc) as n from done where day <= (select a from anchor)
  ) x where x.day = (select a from anchor) - (x.n - 1)::int;
$$;

create or replace function housekeeping() returns void
language plpgsql security definer set search_path = public as $$
declare p record; ab record; r double precision; rdx double precision; vol double precision; nr record;
begin
  -- 1. DNF anyone past their deadline (abandoned tab, refresh, never submitted).
  for p in select id from participants where finished_at is null and deadline_at < now() loop
    perform solve_submit(p.id, true, null, 0, 0, null, '[]'::jsonb, array['TIMEOUT']);
  end loop;

  -- 2. Creator never pressed Start within 10 min: they never saw a scramble, so cancel.
  --    (A creator who started and then DNF'd stays in the pool and can be claimed.)
  update matches m set status = 'cancelled', resolved_at = now()
   where m.status = 'open' and m.created_at < now() - interval '10 minutes'
     and not exists (select 1 from participants pa where pa.match_id = m.id and pa.user_id = m.player_a);

  -- 3. Claimer never pressed Start within 10 min: release the claim (they never saw the scramble).
  update matches m set player_b = null, rating_b = null, status = 'open', claimed_at = null
   where m.status = 'both_claimed' and m.claimed_at < now() - interval '10 minutes'
     and not exists (select 1 from participants pb where pb.match_id = m.id and pb.user_id = m.player_b);

  -- 4. Open matches nobody claimed in 24h. One with a ghost resolves rated, one-sided,
  --    against the ghost (a creator's DNF loses to it). Only ghost-less matches reach the
  --    bye rules below.
  for p in select id from matches where status = 'open' and ghost_solve_id is not null
                                  and created_at < now() - interval '24 hours' loop
    perform resolve_vs_ghost(p.id);
  end loop;
  --    Ghost-less: they become byes.
  --    A creator who DNF'd still loses rating, as a loss to a same-rated provisional opponent
  --    (RD 350), so abandoning a bad scramble is never free.
  for ab in select mt.id, mt.player_a from matches mt
            where mt.status = 'open' and mt.created_at < now() - interval '24 hours'
              and exists (select 1 from solves s where s.match_id = mt.id and s.user_id = mt.player_a and s.dnf)
            for update skip locked loop
    select rating, effective_rd(rd, rating_updated_at), volatility into r, rdx, vol
      from profiles where id = ab.player_a for update;
    select * into nr from glicko2_update(r, rdx, vol, r, 350, 0);
    update profiles set rating = nr.r_new, rd = nr.rd_new, volatility = nr.sigma_new,
                        rating_updated_at = now(), losses = losses + 1
     where id = ab.player_a;
    insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after)
    values (ab.player_a, ab.id, 'loss', r, nr.r_new, nr.rd_new);
  end loop;
  --    Otherwise no rating change, and the creator's solve counts as a solo solve.
  with b as (
    update matches set status = 'bye', resolved_at = now()
     where status = 'open' and created_at < now() - interval '24 hours'
    returning id)
  update solves s set mode = 'solo' from b where s.match_id = b.id and not s.dnf;

  -- 5. Expire idle rooms.
  update rooms set status = 'expired'
   where status <> 'expired' and last_activity_at < now() - interval '2 hours';

  -- 6. Daily events for today and tomorrow (retried every minute until the pool can supply them).
  perform ensure_daily_events();
end $$;

revoke execute on function wca_ao5(int[]), take_scrambles(puzzle_t, int), daily_done(uuid), ensure_daily_events(),
  daily_start(daily_kind), daily_leaderboard(daily_kind, date, int), daily_my_rank(daily_kind, date),
  daily_streak(uuid, daily_kind)
  from public, anon, authenticated;
-- Daily leaderboards and streaks are public (they work logged out)
grant execute on function wca_ao5(int[]), daily_leaderboard(daily_kind, date, int),
  daily_streak(uuid, daily_kind) to anon, authenticated;
-- Used inside RLS policies
grant execute on function daily_done(uuid) to anon, authenticated;
-- Signed in (guests too, via anonymous auth)
grant execute on function daily_start(daily_kind), daily_my_rank(daily_kind, date) to authenticated;
grant execute on function ensure_daily_events(), take_scrambles(puzzle_t, int) to service_role;
