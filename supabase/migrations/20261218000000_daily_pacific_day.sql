-- The Daily's day runs midnight to midnight California time (America/Los_Angeles), not UTC.

-- The Daily's day runs midnight to midnight in this zone (California time, DST included).
create or replace function daily_zone() returns text
language sql immutable as $$ select 'America/Los_Angeles'::text $$;

-- Today's Daily day.
create or replace function daily_today() returns date
language sql stable as $$ select (now() at time zone daily_zone())::date $$;

create or replace function ensure_daily_events() returns void
language plpgsql security definer set search_path = public as $$
declare d date; k daily_kind; n int; arr text[];
begin
  for d in select daily_today() + i from generate_series(0, 1) i loop
    foreach k in array enum_range(null::daily_kind) loop
      continue when exists (select 1 from daily_events where day = d and kind = k);
      n := case k when 'comp' then 5 else 1 end;
      arr := take_scrambles('333', n);
      continue when arr is null;
      insert into daily_events (day, kind, number, scrambles, starts_at, ends_at)
      values (d, k, coalesce((select max(number) from daily_events where kind = k), 0) + 1, arr,
              d::timestamp at time zone daily_zone(), (d + 1)::timestamp at time zone daily_zone())
      on conflict do nothing;
    end loop;
  end loop;
end $$;

-- Public RPC: a day's leaderboard (default today). Ranks complete averages first, then DNF
-- averages, then incomplete; ties by best single. Per-solve times only once the caller has
-- finished all attempts, or the day is over. Guests show as "Guest 1234" (stable per account).
create or replace function daily_leaderboard(p_kind daily_kind, p_day date default null, p_limit int default 100)
returns table (rank bigint, user_id uuid, name text, is_guest boolean, attempts int,
               ao5_ms int, best_ms int, dnfs int, complete boolean, times int[])
language sql stable security definer set search_path = public as $$
  with e as (
    select * from daily_events where kind = p_kind and day = coalesce(p_day, daily_today())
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

-- Public RPC: consecutive Daily days with a completed (not removed) event of this kind, counting
-- back from today, or from yesterday while today's isn't done yet. Shows on profiles.
create or replace function daily_streak(p_user uuid, p_kind daily_kind) returns int
language sql stable security definer set search_path = public as $$
  with done as (
    select e.day from daily_events e
     where e.kind = p_kind
       and (select count(*) from solves s where s.daily_event_id = e.id and s.user_id = p_user) = cardinality(e.scrambles)
       and not exists (select 1 from daily_removals x where x.event_id = e.id and x.user_id = p_user)
  ), anchor as (
    select case when exists (select 1 from done where day = daily_today())
                then daily_today()
                else daily_today() - 1 end as a
  )
  select count(*)::int from (
    select day, row_number() over (order by day desc) as n from done where day <= (select a from anchor)
  ) x where x.day = (select a from anchor) - (x.n - 1)::int;
$$;

revoke execute on function daily_zone(), daily_today() from public, anon, authenticated;
grant execute on function daily_zone(), daily_today() to anon, authenticated;

-- Today's and upcoming events move to Pacific midnights. Applied while it's still the 17th
-- in California, this reopens the 17th's events until 00:00 Pacific (08:00 UTC).
update daily_events
   set starts_at = day::timestamp at time zone daily_zone(),
       ends_at   = (day + 1)::timestamp at time zone daily_zone()
 where day >= daily_today();
