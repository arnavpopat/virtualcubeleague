\set ON_ERROR_STOP 1
\set QUIET 1
-- Daily Scramble + Daily Comp (new_docs/SPEC_2.md § 9-10). Runs after the other files with
-- its own players. Earlier files may have used up the pool, so it adds its own scrambles.
\set DA '''da000000-1400-0000-0000-0000000000a1'''
\set DB '''db000000-1400-0000-0000-0000000000b2'''
\set DG '''d9000000-1400-0000-0000-0000000000c3'''
\set DX '''de000000-1400-0000-0000-0000000000d4'''
reset role;
insert into auth.users (id) values (:DA), (:DB), (:DX);
insert into auth.users (id, is_anonymous) values (:DG, true);
update profiles set username = 'dana' where id = :DA;
update profiles set username = 'dbob' where id = :DB;
update profiles set username = 'dex' where id = :DX;
insert into scrambles (scramble) select 'B D L' || g from generate_series(1, 40) g;

-- ---- events ----
set role service_role; select ensure_daily_events(); reset role;
select count(*) = 4 as ok from daily_events \gset
\if :ok \echo PASS: daily: events for today and tomorrow (comp + scramble) \else \echo FAIL: daily: events \endif
set role service_role; select ensure_daily_events(); reset role;
select count(*) = 4 as ok from daily_events \gset
\if :ok \echo PASS: daily: ensure_daily_events is idempotent \else \echo FAIL: daily: duplicate events \endif
select (select cardinality(scrambles) from daily_events where kind = 'comp' limit 1) = 5
   and (select cardinality(scrambles) from daily_events where kind = 'scramble' limit 1) = 1
   and (select array_agg(number order by day) from daily_events where kind = 'comp') = '{1,2}' as ok \gset
\if :ok \echo PASS: daily: 5 comp scrambles, 1 daily scramble, numbered per kind \else \echo FAIL: daily: event shape \endif
-- The day runs midnight to midnight California time (daily_zone()), not UTC.
select bool_and(day = daily_today() + (number - 1)
                and starts_at = day::timestamp at time zone 'America/Los_Angeles'
                and ends_at = (day + 1)::timestamp at time zone 'America/Los_Angeles'
                and ends_at - starts_at between interval '23 hours' and interval '25 hours') as ok
  from daily_events \gset
\if :ok \echo PASS: daily: events run midnight to midnight California time \else \echo FAIL: daily: Pacific day \endif
set role service_role; select housekeeping(); reset role;
select count(*) = 4 as ok from daily_events \gset
\if :ok \echo PASS: daily: housekeeping keeps them (no duplicates) \else \echo FAIL: daily: housekeeping \endif

set role anon;
do $$ begin perform scrambles from daily_events; raise exception 'FAIL: daily scrambles readable';
exception when insufficient_privilege then raise notice 'PASS: daily: scrambles hidden'; end $$;
select count(*) = 4 as ok from daily_events \gset
\if :ok \echo PASS: daily: event metadata is public \else \echo FAIL: daily: metadata \endif
do $$ begin perform * from daily_start('scramble'); raise exception 'FAIL: logged-out daily_start';
exception when insufficient_privilege then raise notice 'PASS: daily: daily_start needs a session'; end $$;
reset role;

-- ---- dana plays the comp: abandons attempt 0 (starts again) -> DNF, then 4 solves ----
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
select participant_id as a0, scramble as s0 from daily_start('comp') \gset
select (attempt_idx = 1) as ok from daily_start('comp') \gset
\if :ok \echo PASS: daily: abandoned attempt becomes DNF, next attempt starts \else \echo FAIL: daily: abandon \endif
reset role;
select (dnf and flags = '{ABANDONED}' and mode = 'daily' and attempt_idx = 0 and scramble = :'s0') as ok
  from solves where participant_id = :'a0' \gset
\if :ok \echo PASS: daily: abandoned attempt recorded as DNF on the right scramble \else \echo FAIL: daily: abandoned solve row \endif
select id as a1 from participants where user_id = :DA and attempt_idx = 1 \gset
set role service_role; select solve_submit(:'a1', false, 10000, 55, 45, 2000, '[]', '{}') is not null as x \gset reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
select participant_id as a2 from daily_start('comp') \gset
reset role; set role service_role; select solve_submit(:'a2', false, 12000, 55, 45, 2000, '[]', '{}') is not null as x \gset reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
select participant_id as a3 from daily_start('comp') \gset
reset role; set role service_role; select solve_submit(:'a3', false, 11000, 55, 45, 2000, '[]', '{}') is not null as x \gset reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
select participant_id as a4 from daily_start('comp') \gset
reset role; set role service_role; select solve_submit(:'a4', false, 9000, 55, 45, 2000, '[]', '{}') is not null as x \gset reset role;
-- dana: DNF, 10.00, 12.00, 11.00, 9.00 -> drop 9.00 and the DNF -> mean(10, 11, 12) = 11.00
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
do $$ begin perform * from daily_start('comp'); raise exception 'FAIL: 6th attempt allowed';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: daily: max 5 attempts (%)', sqlerrm; end $$;
reset role;
select (best_single_ms = 9000) as ok from profiles where id = :DA \gset
\if :ok \echo PASS: daily: daily solves count toward best single \else \echo FAIL: daily: best single \endif

-- ---- inspection is enforced on daily solves too ----
set role authenticated; select set_config('request.jwt.claim.sub', :DB, false) \gset
select participant_id as b0 from daily_start('comp') \gset
reset role;
update participants set started_at = now() - interval '40 seconds' where id = :'b0';
set role service_role; select solve_submit(:'b0', false, 8000, 50, 40, 1000, '[]', '{}') is not null as x \gset reset role;
select (dnf and 'INSPECTION' = any(flags)) as ok from solves where participant_id = :'b0' \gset
\if :ok \echo PASS: daily: inspection enforced (40s reveal-to-submit for an 8s solve = DNF) \else \echo FAIL: daily: inspection not enforced \endif
set role authenticated; select set_config('request.jwt.claim.sub', :DB, false) \gset
select participant_id as b1 from daily_start('comp') \gset
reset role; set role service_role; select solve_submit(:'b1', false, 8500, 50, 40, 1000, '[]', '{}') is not null as x \gset reset role;

-- ---- leaderboard: WCA Ao5, ranking, visibility ----
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
select (rank = 1 and ao5_ms = 11000 and best_ms = 9000 and dnfs = 1 and complete and name = 'dana') as ok
  from daily_leaderboard('comp') where user_id = :DA \gset
\if :ok \echo PASS: daily: WCA Ao5 with one DNF = 11.00, ranked first \else \echo FAIL: daily: ao5 / rank \endif
select (rank = 2 and not complete and ao5_ms is null and attempts = 2) as ok from daily_leaderboard('comp') where user_id = :DB \gset
\if :ok \echo PASS: daily: incomplete ranks below complete \else \echo FAIL: daily: incomplete ranking \endif
select (times is not null) as ok from daily_leaderboard('comp') where user_id = :DB \gset
\if :ok \echo PASS: daily: a finished player sees per-solve times \else \echo FAIL: daily: times hidden from finisher \endif
select (r.rank = 1 and r.total = 2) as ok from daily_my_rank('comp') r \gset
\if :ok \echo PASS: daily: daily_my_rank \else \echo FAIL: daily: daily_my_rank \endif
select count(*) >= 1 as ok from solves where daily_event_id is not null and user_id = :DB \gset
\if :ok \echo PASS: daily: a finished player can replay others \else \echo FAIL: daily: finisher cannot replay \endif
select set_config('request.jwt.claim.sub', :DB, false) \gset
select (times is null and ao5_ms = 11000) as ok from daily_leaderboard('comp') where user_id = :DA \gset
\if :ok \echo PASS: daily: unfinished player sees ranks and averages but not times \else \echo FAIL: daily: times leak \endif
select count(*) = 0 as ok from solves where daily_event_id is not null and user_id = :DA \gset
\if :ok \echo PASS: daily: unfinished player cannot read others solves \else \echo FAIL: daily: replay leak \endif
reset role;
set role anon;
select (count(*) = 2 and bool_and(times is null)) as ok from daily_leaderboard('comp') \gset
\if :ok \echo PASS: daily: leaderboard public when logged out, without times \else \echo FAIL: daily: anon leaderboard \endif
reset role;

-- ---- guests: Daily Scramble yes, Daily Comp no; shown as "Guest 1234" ----
set role authenticated; select set_config('request.jwt.claim.sub', :DG, false) \gset
do $$ begin perform * from daily_start('comp'); raise exception 'FAIL: guest played comp';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: daily: guests cannot play the comp'; end $$;
select participant_id as g0 from daily_start('scramble') \gset
reset role; set role service_role; select solve_submit(:'g0', false, 14000, 50, 40, 1000, '[]', '{}') is not null as x \gset reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :DG, false) \gset
select (is_guest and name ~ '^Guest [0-9]{4}$' and complete and best_ms = 14000) as ok
  from daily_leaderboard('scramble') where user_id = :DG \gset
\if :ok \echo PASS: daily: guest plays the Daily Scramble, listed as Guest NNNN \else \echo FAIL: daily: guest scramble \endif
do $$ begin perform * from daily_start('scramble'); raise exception 'FAIL: second daily scramble';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: daily: one Daily Scramble attempt'; end $$;
reset role;

-- ---- abandoned at the deadline: housekeeping DNFs it ----
set role authenticated; select set_config('request.jwt.claim.sub', :DX, false) \gset
select participant_id as x0 from daily_start('scramble') \gset
reset role;
update participants set deadline_at = now() - interval '1 second' where id = :'x0';
set role service_role; select housekeeping(); reset role;
select (dnf and 'TIMEOUT' = any(flags)) as ok from solves where participant_id = :'x0' \gset
\if :ok \echo PASS: daily: an attempt past its deadline is DNF \else \echo FAIL: daily: deadline \endif

-- ---- admin removal hides a result from the leaderboard and the streak ----
select id as comp_today from daily_events where kind = 'comp' and day = daily_today() \gset
select (daily_streak(:DA, 'comp') = 1 and daily_streak(:DB, 'comp') = 0) as ok \gset
\if :ok \echo PASS: daily: streak counts completed days \else \echo FAIL: daily: streak \endif
insert into daily_removals (event_id, user_id, reason) values (:'comp_today', :DA, 'test');
set role anon;
select count(*) = 0 as ok from daily_leaderboard('comp') where user_id = :DA \gset
\if :ok \echo PASS: daily: a removed result leaves the leaderboard \else \echo FAIL: daily: removal \endif
select daily_streak(:DA, 'comp') = 0 as ok \gset
\if :ok \echo PASS: daily: a removed result does not count toward the streak \else \echo FAIL: daily: streak after removal \endif
do $$ begin perform * from daily_removals; raise exception 'FAIL: removals readable';
exception when insufficient_privilege then raise notice 'PASS: daily: removals are server-only'; end $$;
reset role;
delete from daily_removals where event_id = :'comp_today' and user_id = :DA;

-- ---- streak over several days (yesterday + the day before count until today is done) ----
insert into daily_events (day, kind, number, scrambles, starts_at, ends_at)
select d, 'comp', 100 + i, '{a,b,c,d,e}', d::timestamp at time zone daily_zone(), (d + 1)::timestamp at time zone daily_zone()
  from (select daily_today() - i as d, i from generate_series(1, 2) i) x;
insert into solves (user_id, scramble, time_ms, mode, daily_event_id, attempt_idx)
select :DB, 'x', 9000, 'daily', e.id, a from daily_events e, generate_series(0, 4) a
 where e.kind = 'comp' and e.day < daily_today();
select (daily_streak(:DB, 'comp') = 2) as ok \gset
\if :ok \echo PASS: daily: streak continues from yesterday while today is unfinished \else \echo FAIL: daily: multi-day streak \endif
select (daily_streak(:DA, 'comp') = 1) as ok \gset
\if :ok \echo PASS: daily: a gap breaks the streak \else \echo FAIL: daily: gap \endif

-- ---- after the day ends, times and replays are open to everyone ----
update daily_events set starts_at = starts_at - interval '2 days', ends_at = now() - interval '1 second' where id = :'comp_today';
set role authenticated; select set_config('request.jwt.claim.sub', :DX, false) \gset
select count(*) >= 5 as ok from solves where daily_event_id = :'comp_today' and user_id = :DA \gset
\if :ok \echo PASS: daily: once the day is over, anyone signed in can replay \else \echo FAIL: daily: replay after day end \endif
reset role;
set role anon;
select bool_and(times is not null) as ok from daily_leaderboard('comp') \gset
\if :ok \echo PASS: daily: once the day is over, times are public \else \echo FAIL: daily: times after day end \endif
reset role;

-- ---- account deletion takes daily results and removals with it ----
insert into daily_removals (event_id, user_id) values (:'comp_today', :DB);
set role service_role; select delete_account(:DB); reset role;
select (select count(*) from solves where user_id = :DB) = 0
   and (select count(*) from participants where user_id = :DB) = 0
   and (select count(*) from daily_removals where user_id = :DB) = 0 as ok \gset
\if :ok \echo PASS: daily: deleting an account removes its daily results \else \echo FAIL: daily: account deletion \endif

-- ---- server-only helpers ----
set role authenticated; select set_config('request.jwt.claim.sub', :DA, false) \gset
do $$ begin perform ensure_daily_events(); raise exception 'FAIL: client can create daily events';
exception when insufficient_privilege then raise notice 'PASS: daily: ensure_daily_events is server-only'; end $$;
do $$ begin perform take_scrambles('333', 1); raise exception 'FAIL: client can take scrambles';
exception when insufficient_privilege then raise notice 'PASS: daily: take_scrambles is server-only'; end $$;
reset role;
