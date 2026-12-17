\set ON_ERROR_STOP 1
\set QUIET 1
-- Schema security & behavior tests. Run via tests/db/run.sh; every check prints PASS or FAIL.
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''cccccccc-0000-0000-0000-000000000003'''
\set G '''99999999-0000-0000-0000-000000000009'''
-- setup as superuser
insert into auth.users (id) values (:A),(:B),(:C);
insert into auth.users (id, is_anonymous) values (:G, true);
insert into scrambles (scramble) select 'R U F' || g from generate_series(1, 20) g;
select 'profiles auto-created: ' || count(*) from profiles;

-- ---- profile guard (#4) ----
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
update profiles set username = 'alice' where id = auth.uid();
do $$ begin
  update profiles set rating = 3000 where id = auth.uid();
  raise exception 'FAIL #4: client changed own rating';
exception when insufficient_privilege then raise notice 'PASS #4: rating not client-writable';
end $$;
do $$ begin
  update profiles set username = 'x' where id = auth.uid();
  raise exception 'FAIL: bad username accepted';
exception when check_violation then raise notice 'PASS: username format enforced';
end $$;
select set_config('request.jwt.claim.sub', :B, false); update profiles set username='bob' where id=auth.uid();
select set_config('request.jwt.claim.sub', :C, false); update profiles set username='carl' where id=auth.uid();

-- ---- ranked: A creates, starts ----
select set_config('request.jwt.claim.sub', :A, false);
select ranked_enqueue() as m1 \gset
select ranked_enqueue() = :'m1' as idempotent \gset
\if :idempotent \echo PASS: enqueue idempotent \else \echo FAIL: enqueue not idempotent \endif
do $$ begin
  perform scramble from matches;
  raise exception 'FAIL #2/#3: matches.scramble readable';
exception when insufficient_privilege then raise notice 'PASS: matches.scramble hidden';
end $$;
select count(*) as n from my_matches \gset
\echo PASS #1/#2: my_matches works (:n rows)

-- B tries to claim before A started: should create a new match, not claim A's
select set_config('request.jwt.claim.sub', :B, false);
select ranked_enqueue() <> :'m1' as separate \gset
\if :separate \echo PASS #9: unstarted match not claimable \else \echo FAIL #9 \endif
reset role; delete from matches where player_a = :B; update scrambles set used=false where scramble not in (select scramble from matches);
set role authenticated;

-- stranger C cannot start A's open match (#5)
select set_config('request.jwt.claim.sub', :C, false);
do $$ begin
  perform * from match_start((select id from matches limit 1));
  raise exception 'FAIL #5: stranger started match';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS #5: stranger rejected (%)', sqlerrm;
end $$;
select set_config('request.jwt.claim.sub', :C, false);
do $$ begin
  perform * from match_start('aaaaaaaa-0000-0000-0000-000000000000'::uuid);
exception when raise_exception then raise notice 'PASS: nonexistent match rejected';
end $$;

select set_config('request.jwt.claim.sub', :A, false);
select participant_id as pa, scramble as scr from match_start(:'m1') \gset
\echo A started, scramble = :scr
do $$ begin
  perform * from match_start((select id from my_matches limit 1));
  raise exception 'FAIL: double start allowed';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS: second start rejected (%)', sqlerrm;
end $$;


-- B claims A's match now
select set_config('request.jwt.claim.sub', :B, false);
select ranked_enqueue() = :'m1' as claimed \gset
\if :claimed \echo PASS: B claimed the started match \else \echo FAIL B did not claim \endif
select participant_id as pb from match_start(:'m1') \gset

-- server submits both (service role)
reset role; set role service_role;
select solve_submit(:'pa', false, 12345, 60, 50, 3000, '[{"m":"R","t":0}]', '{HIGH_TPS}') is not null as ok \gset
select solve_submit(:'pb', false, 15000, 62, 52, 4000, '[{"m":"U","t":0}]', '{}') is not null as ok \gset
reset role;
select (status = 'resolved' and winner = :A) as ok from matches where id = :'m1' \gset
\if :ok \echo PASS: faster solve wins ranked match \else \echo FAIL: ranked resolution \endif
select (round(rating::numeric,2) = 1662.31 and wins = 1) as ok from profiles where id = :A \gset
\if :ok \echo PASS: Glicko-2 rating applied (1500 -> 1662.31) \else \echo FAIL: rating update \endif

-- replay visibility (#7) and flags hidden (#3)
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select count(*) as visible from solves where match_id = :'m1' \gset

select (count(*) = 2) as both from solves where match_id = :'m1' \gset
\if :both \echo PASS #7: opponent solve visible after resolve \else \echo FAIL #7 \endif
do $$ begin
  perform flags from solves;
  raise exception 'FAIL #3: flags readable';
exception when insufficient_privilege then raise notice 'PASS #3: solves.flags hidden';
end $$;
select set_config('request.jwt.claim.sub', :C, false);
select count(*) as cvis from solves where match_id = :'m1' \gset
select :cvis = 0 as ok \gset
\if :ok \echo PASS: stranger cannot see match solves \else \echo FAIL: stranger sees solves \endif
-- The matchmaking tests in this file are about real opponents. Age this match out of the
-- 90-day ghost window so nobody gets a ghost of it here; ghost_test.sql covers ghosts.
reset role;
update matches set resolved_at = now() - interval '91 days' where id = :'m1';
set role authenticated;

-- ---- rooms ----
select set_config('request.jwt.claim.sub', :A, false);
select room_create('bo3') as code \gset
\echo PASS #8: room code generated = :code
select set_config('request.jwt.claim.sub', :G, false);
do $$ begin perform room_create('single'); raise exception 'FAIL: guest created room';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: guest cannot create room'; end $$;
select room_join(:'code') is not null as joined \gset
select count(*) as np from room_players \gset
\echo PASS #6: room_players readable without recursion (:np players)

-- format: host only, before the first round
select set_config('vcl.code', :'code', false);
do $$ begin perform room_set_format(current_setting('vcl.code'), 'ao5'); raise exception 'FAIL: guest changed format';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: only the host changes the format (%)', sqlerrm; end $$;
select set_config('request.jwt.claim.sub', :A, false);
select room_set_format(:'code', 'ao5');
select room_set_format(:'code', 'bo3');
reset role;
select (format = 'bo3') as ok from rooms where code = :'code' \gset
\if :ok \echo PASS: host can change the format in the lobby \else \echo FAIL: host format change \endif
set role authenticated;
-- heartbeat: members only
select room_heartbeat(:'code');
select set_config('request.jwt.claim.sub', :C, false);
do $$ begin perform room_heartbeat(current_setting('vcl.code')); raise exception 'FAIL: non-member heartbeat';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: heartbeat is members-only'; end $$;
select set_config('request.jwt.claim.sub', :G, false);

-- realtime: private room channels (members receive + track presence; nobody but the server broadcasts)
reset role;
insert into realtime.messages (topic, extension, payload) values ('room:' || :'code', 'broadcast', '{}');
set role authenticated;
select set_config('realtime.topic', 'room:' || :'code', false);
select set_config('request.jwt.claim.sub', :A, false);
select count(*) = 1 as ok from realtime.messages \gset
\if :ok \echo PASS: member receives room broadcasts \else \echo FAIL: member cannot receive broadcasts \endif
do $$ begin
  insert into realtime.messages (topic, extension, payload)
    values (current_setting('realtime.topic'), 'broadcast', '{"event":"round_result"}');
  raise exception 'FAIL: client sent a broadcast';
exception when insufficient_privilege then raise notice 'PASS: clients cannot send broadcasts';
end $$;
insert into realtime.messages (topic, extension, payload) values ('room:' || :'code', 'presence', '{}');
\echo PASS: member can track presence
select set_config('request.jwt.claim.sub', :C, false);
select count(*) = 0 as ok from realtime.messages \gset
\if :ok \echo PASS: non-member cannot receive room messages \else \echo FAIL: non-member receives room messages \endif
do $$ begin
  insert into realtime.messages (topic, extension, payload) values (current_setting('realtime.topic'), 'presence', '{}');
  raise exception 'FAIL: non-member tracked presence';
exception when insufficient_privilege then raise notice 'PASS: non-member cannot track presence';
end $$;
select set_config('request.jwt.claim.sub', :G, false);
select room_ready(:'code', true) as r1 \gset
select set_config('request.jwt.claim.sub', :A, false);
select room_ready(:'code', true) as allready \gset
\echo all ready: :allready
reset role; set role service_role;
select id as rr1 from room_start_round(:'code') \gset
-- scramble is refused during the countdown
reset role; set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select set_config('vcl.rr', :'rr1', false);
do $$ begin
  perform room_round_scramble(current_setting('vcl.rr')::uuid);
  raise exception 'FAIL: scramble returned before starts_at';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS: scramble refused before starts_at (%)', sqlerrm;
end $$;
reset role; update room_rounds set starts_at = now() - interval '1 second';
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select room_round_scramble(:'rr1') is not null as ok \gset
\if :ok \echo PASS: member gets scramble once starts_at passes \else \echo FAIL: member scramble \endif
select set_config('request.jwt.claim.sub', :C, false);
do $$ begin
  perform room_round_scramble(current_setting('vcl.rr')::uuid);
  raise exception 'FAIL: non-member got room scramble';
exception when raise_exception then
  if sqlerrm like 'FAIL%' then raise; end if;
  raise notice 'PASS: non-member cannot fetch room scramble (%)', sqlerrm;
end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
do $$ begin perform scramble from room_rounds; raise exception 'FAIL #3: room scramble readable';
exception when insufficient_privilege then raise notice 'PASS #3: room_rounds.scramble hidden'; end $$;
select count(*) as nr from room_rounds \gset
\echo member sees :nr round(s)
select set_config('request.jwt.claim.sub', :C, false);
select count(*) as cr from room_rounds \gset
select :cr = 0 as ok \gset
\if :ok \echo PASS: non-member cannot see rounds \else \echo FAIL: non-member sees rounds \endif
reset role; set role service_role;
select solve_submit(p.id, false, case when p.user_id = :A then 9000 else 9005 end, 55, 45, 2000, '[]', '{}')
  from participants p where room_round_id = :'rr1';
reset role;
select (winner is null and resolved_at is not null) as ok from room_rounds where id = :'rr1' \gset
\if :ok \echo PASS: times within 10ms are a draw \else \echo FAIL: draw rule \endif
select (status = 'lobby') as ok from rooms where code = :'code' \gset
\if :ok \echo PASS: bo3 room returns to lobby after round 1 \else \echo FAIL: room status after round \endif
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
do $$ begin perform room_set_format(current_setting('vcl.code'), 'single'); raise exception 'FAIL: format changed mid-match';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: format locked once the match starts'; end $$;
reset role;

-- ---- rematch: finished matches only, idempotent, same players and format ----
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select room_create('single') as rc \gset
select set_config('request.jwt.claim.sub', :G, false);
select room_join(:'rc') is not null as ok \gset
select room_ready(:'rc', true) as r1 \gset
select set_config('request.jwt.claim.sub', :A, false);
select room_ready(:'rc', true) as r2 \gset
do $$ begin perform room_rematch(current_setting('vcl.code'), auth.uid()); raise exception 'FAIL: client called room_rematch';
exception when insufficient_privilege then raise notice 'PASS: room_rematch is server-only'; end $$;
reset role; set role service_role;
select id as rr2 from room_start_round(:'rc') \gset
select set_config('vcl.rc', :'rc', false);
do $$ begin perform room_rematch(current_setting('vcl.rc'), (select host from rooms where code = current_setting('vcl.rc')));
  raise exception 'FAIL: rematch before the match finished';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: no rematch before the match finishes'; end $$;
select solve_submit(p.id, false, 8000, 50, 40, 0, '[]', '{}') from participants p where room_round_id = :'rr2';
select room_rematch(:'rc', :A) as new1 \gset
select room_rematch(:'rc', :G) as new2 \gset
reset role;
select (:'new1' = :'new2') as ok \gset
\if :ok \echo PASS: rematch is idempotent (both players land in one room) \else \echo FAIL: two rematch rooms \endif
select (r.format = 'single' and r.status = 'lobby' and (select count(*) from room_players where room_id = r.id) = 2) as ok
  from rooms r where r.code = :'new1' \gset
\if :ok \echo PASS: rematch room has both players and the same format \else \echo FAIL: rematch room contents \endif

-- ---- housekeeping (#9 stuck claims) ----
-- B claims a fresh match from C, never starts; C started
set role authenticated; select set_config('request.jwt.claim.sub', :C, false);
select ranked_enqueue() as m2 \gset
select participant_id as pc from match_start(:'m2') \gset
select set_config('request.jwt.claim.sub', :B, false);
select ranked_enqueue() as mb \gset
select :'mb' <> :'m2' as ok \gset
\if :ok \echo PASS: rating window respected (B 1338 vs C 1500, window +-100) \else \echo FAIL: matched outside window \endif
reset role;
delete from matches where id = :'mb';
update scrambles set used = false where scramble not in (select scramble from matches);
update matches set created_at = now() - interval '20 minutes' where id = :'m2';
set role authenticated; select set_config('request.jwt.claim.sub', :B, false);
select ranked_enqueue() = :'m2' as ok \gset
\if :ok \echo PASS: window widens with match age (+-200 after 20 min) \else \echo FAIL: window did not widen \endif
reset role;
update matches set claimed_at = now() - interval '11 minutes' where id = :'m2';
set role service_role; select housekeeping(); reset role;
select (status = 'open' and player_b is null and claimed_at is null) as ok from matches where id = :'m2' \gset
\if :ok \echo PASS #9: unstarted claim released after 10 min \else \echo FAIL #9: claim not released \endif
-- C's deadline passes -> DNF -> match stays open and claimable
update participants set deadline_at = now() - interval '1 second' where id = :'pc';
set role service_role; select housekeeping(); reset role;
select (status = 'open') as ok from matches where id = :'m2' \gset
\if :ok \echo PASS: creator DNF stays in pool \else \echo FAIL: creator DNF match not open \endif
select rating as c_before from profiles where id = :C \gset
set role authenticated; select set_config('request.jwt.claim.sub', :B, false);
select ranked_enqueue() = :'m2' as ok \gset
\if :ok \echo PASS: DNF match claimed by next player \else \echo FAIL: DNF match not claimed \endif
select participant_id as pb2 from match_start(:'m2') \gset
reset role; set role service_role;
select solve_submit(:'pb2', false, 20000, 70, 60, 5000, '[]', '{}') is not null as ok \gset
reset role;
select (m.status = 'resolved' and m.winner = :B and p.rating < :c_before) as ok
  from matches m, profiles p where m.id = :'m2' and p.id = :C \gset
\if :ok \echo PASS: claimer beats DNF, abandoner loses rating \else \echo FAIL: DNF resolution \endif
-- creator who never pressed Start: cancelled after 10 min
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select ranked_enqueue() as m3 \gset
reset role; update matches set created_at = now() - interval '11 minutes' where id = :'m3';
set role service_role; select housekeeping(); reset role;
select (status = 'cancelled') as ok from matches where id = :'m3' \gset
\if :ok \echo PASS: never-started match cancelled \else \echo FAIL: never-started match \endif

-- ---- inspection enforced by solve_submit, not the client ----
-- A: revealed 25s ago, 10s solve -> 15s inspection, within 15s + 5s slack.
-- C: revealed 60s ago, 10s solve -> 50s inspection -> DNF.
reset role;
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, claimed_at)
  values ('33333333-3333-3333-3333-333333333333', 'L D B', :A, :C, 1500, 1500, 'both_claimed', now());
insert into participants (id, match_id, user_id, started_at) values
  ('44444444-4444-4444-4444-444444444441', '33333333-3333-3333-3333-333333333333', :A, now() - interval '25 seconds'),
  ('44444444-4444-4444-4444-444444444442', '33333333-3333-3333-3333-333333333333', :C, now() - interval '60 seconds');
set role service_role;
select solve_submit('44444444-4444-4444-4444-444444444441', false, 10000, 50, 40, 0, '[]', '{}') is not null as ok \gset
select solve_submit('44444444-4444-4444-4444-444444444442', false, 10000, 50, 40, 0, '[]', '{}') is not null as ok \gset
reset role;
select (not dnf) as ok from solves where participant_id = '44444444-4444-4444-4444-444444444441' \gset
\if :ok \echo PASS: 15s inspection within slack accepted \else \echo FAIL: legit inspection rejected \endif
select (dnf and 'INSPECTION' = any(flags)) as ok from solves where participant_id = '44444444-4444-4444-4444-444444444442' \gset
\if :ok \echo PASS: 50s inspection is DNF despite client claiming 0 \else \echo FAIL: long inspection accepted \endif
select (winner = :A) as ok from matches where id = '33333333-3333-3333-3333-333333333333' \gset
\if :ok \echo PASS: inspection DNF loses the match \else \echo FAIL: inspection DNF resolution \endif

-- ---- abandoned match: unclaimed 24h ----
-- B started and DNF'd -> bye, but B loses rating. C finished -> bye, no change, solve becomes solo.
reset role;
insert into matches (id, scramble, player_a, rating_a, created_at) values
  ('55555555-5555-5555-5555-555555555555', 'B2 L', :B, 1500, now() - interval '25 hours'),
  ('66666666-6666-6666-6666-666666666666', 'D2 F', :C, 1500, now() - interval '25 hours');
insert into participants (id, match_id, user_id, started_at, deadline_at) values
  ('77777777-7777-7777-7777-777777777771', '55555555-5555-5555-5555-555555555555', :B,
   now() - interval '25 hours', now() - interval '24 hours'),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666666', :C,
   now() - interval '20 seconds', now() + interval '9 minutes');
set role service_role;
select solve_submit('77777777-7777-7777-7777-777777777772', false, 10000, 50, 40, 0, '[]', '{}') is not null as ok \gset
reset role;
select rating as b_before, losses as b_losses from profiles where id = :B \gset
select rating as c_before from profiles where id = :C \gset
set role service_role; select housekeeping(); reset role;
select (m.status = 'bye' and p.rating < :b_before and p.losses = :b_losses + 1
        and exists (select 1 from rating_history h where h.match_id = m.id and h.user_id = :B and h.outcome = 'loss')) as ok
  from matches m, profiles p where m.id = '55555555-5555-5555-5555-555555555555' and p.id = :B \gset
\if :ok \echo PASS: abandoned unclaimed match costs the creator rating \else \echo FAIL: abandon was free \endif
select (m.status = 'bye' and p.rating = :c_before and s.mode = 'solo') as ok
  from matches m, profiles p, solves s
 where m.id = '66666666-6666-6666-6666-666666666666' and p.id = :C and s.match_id = m.id \gset
\if :ok \echo PASS: finished unclaimed match is a bye, solve counted as solo \else \echo FAIL: normal bye \endif

-- ---- leaderboard: rated players under leaderboard_rd_cutoff() ----
-- Today the cutoff (351) lists everyone who has played ranked, provisional included.
\set NR '''ab000000-0000-0000-0000-0000000000ab'''
insert into auth.users (id, raw_user_meta_data) values (:NR, '{"username": "never_rated"}');
update profiles set rd = 50, rating_updated_at = now() where id = :A;
update profiles set rd = 50, rating_updated_at = now() - interval '200 days' where id = :B;
set role anon;
select (exists (select 1 from leaderboard_all_time where user_id = :A)
        and exists (select 1 from leaderboard_all_time where user_id = :B)
        and not exists (select 1 from leaderboard_all_time where user_id = :NR)) as ok \gset
\if :ok \echo PASS: leaderboard lists every rated player, not unrated accounts \else \echo FAIL: leaderboard everyone \endif
reset role;
delete from profiles where id = :NR;
delete from auth.users where id = :NR;
-- With the cutoff back at 110, an inactive player's grown RD drops them off.
begin;
create or replace function leaderboard_rd_cutoff() returns double precision language sql immutable as $$ select 110::double precision $$;
set local role anon;
select (exists (select 1 from leaderboard_all_time where user_id = :A)
        and not exists (select 1 from leaderboard_all_time where user_id = :B)) as ok \gset
rollback;
\if :ok \echo PASS: cutoff 110: inactive player drops off leaderboard \else \echo FAIL: leaderboard RD \endif
select (exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'rating_history')
        and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                        and tablename in ('matches', 'solves', 'room_rounds', 'scrambles'))) as ok \gset
\if :ok \echo PASS: only rating_history published to Postgres Changes \else \echo FAIL: realtime publication \endif

-- ---- matchmaking rules ----
\set D '''dddddddd-1111-0000-0000-000000000011'''
\set E '''eeeeeeee-1111-0000-0000-000000000012'''
reset role;
insert into auth.users (id) values (:D), (:E);
update scrambles set used = false;
set role authenticated;
-- D creates + starts, E claims + both finish -> resolved
select set_config('request.jwt.claim.sub', :D, false);
select ranked_enqueue() as md1 \gset
select participant_id as pd1 from match_start(:'md1') \gset
select set_config('request.jwt.claim.sub', :E, false);
select ranked_enqueue() = :'md1' as ok \gset
\if :ok \echo PASS: E claimed the started match of D \else \echo FAIL: E did not claim the match of D \endif
select participant_id as pe1 from match_start(:'md1') \gset
reset role; set role service_role;
select solve_submit(:'pd1', false, 9000, 50, 40, 0, '[]', '{}') is not null as ok \gset
select solve_submit(:'pe1', false, 9500, 50, 40, 0, '[]', '{}') is not null as ok \gset
reset role; set role authenticated;
-- No self-match: D's next open match is never handed back to D.
select set_config('request.jwt.claim.sub', :D, false);
select ranked_enqueue() as md2 \gset
select participant_id as pd2 from match_start(:'md2') \gset
reset role; set role service_role;
select solve_submit(:'pd2', false, 9000, 50, 40, 0, '[]', '{}') is not null as ok \gset
reset role; set role authenticated;
select set_config('request.jwt.claim.sub', :D, false);
select ranked_enqueue() as md3 \gset
select (:'md3' <> :'md2') as ok \gset
\if :ok \echo PASS: never matched against yourself \else \echo FAIL: self-match \endif
-- No repeat opponent: E's last opponent was D, so E doesn't get D's open match.
select set_config('request.jwt.claim.sub', :E, false);
select ranked_enqueue() as me2 \gset
select (:'me2' <> :'md2') as ok \gset
\if :ok \echo PASS: no rematch against the last opponent \else \echo FAIL: matched the same opponent twice in a row \endif
reset role;
delete from matches where id in (:'md3', :'me2');
delete from participants where match_id = :'md2';
delete from solves where match_id = :'md2';
delete from matches where id = :'md2';

-- ---- fastest leaderboard: ranked, verified, unflagged only ----
\set F '''f5000000-0000-0000-0000-00000000005f'''
reset role;
insert into auth.users (id) values (:F);
update profiles set username = 'speedy' where id = :F;
insert into solves (user_id, scramble, dnf, time_ms, mode, flags) values
  (:F, 'R', false, 4000, 'ranked', '{HIGH_TPS}'),   -- flagged: ignored
  (:F, 'U', false, 3000, 'solo', '{}'),             -- solo: ignored
  (:F, 'F', true, null, 'ranked', '{}'),            -- DNF: ignored
  (:F, 'D', false, 9500, 'ranked', '{}');           -- counts
set role anon;
select (best_ms = 9500 and solves = 1) as ok from leaderboard_fastest where user_id = :F \gset
\if :ok \echo PASS: fastest leaderboard counts only clean ranked solves \else \echo FAIL: fastest leaderboard filter \endif
do $$ begin perform flags from solves; raise exception 'FAIL: flags readable via anon';
exception when insufficient_privilege then raise notice 'PASS: flags still hidden from anon'; end $$;
reset role;

-- ---- admin review: approve counts a flagged solve, remove drops a solve and its best single ----
\set FR '''f5000000-0000-0000-0000-0000000000f1'''
\set FM '''f5000000-0000-0000-0000-0000000000f2'''
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, winner, resolved_at)
  values (:FM, 'B', :F, :A, 1500, 1500, 'resolved', :F, now());
insert into participants (id, match_id, user_id) values (:FR, :FM, :F);
insert into solves (participant_id, match_id, user_id, scramble, dnf, time_ms, mode, flags)
  values (:FR, :FM, :F, 'B', false, 2000, 'ranked', '{LOW_MOVE_COUNT}');
update profiles set best_single_ms = 2000 where id = :F;
select id as fr_solve from solves where participant_id = :FR \gset
select id as r_solve from solves where user_id = :F and scramble = 'R' \gset
set role service_role;
select admin_review_solve(:'r_solve', 'approved', :A);
reset role;
select (best_ms = 4000 and solves = 2) as ok from leaderboard_fastest where user_id = :F \gset
\if :ok \echo PASS: review: an approved flagged solve counts on Fastest \else \echo FAIL: review approve \endif
set role service_role;
select admin_review_solve(:'fr_solve', 'removed', :A);
reset role;
select (best_single_ms is null) as ok from profiles where id = :F \gset
\if :ok \echo PASS: review: a removed solve leaves the best single \else \echo FAIL: review remove best single \endif
set role service_role;
select admin_review_solve(:'fr_solve', null, :A), admin_review_solve(:'r_solve', null, :A);
reset role;
select (p.best_single_ms = 2000 and f.best_ms = 9500 and f.solves = 1
        and not exists (select 1 from solve_reviews where solve_id in (:'r_solve', :'fr_solve'))) as ok
  from profiles p, leaderboard_fastest f where p.id = :F and f.user_id = :F \gset
\if :ok \echo PASS: review: clearing a verdict restores the solve \else \echo FAIL: review clear \endif
set role authenticated; select set_config('request.jwt.claim.sub', :A, false) \gset
do $$ begin perform admin_review_solve(gen_random_uuid(), 'approved', auth.uid()); raise exception 'FAIL: users can review solves';
exception when insufficient_privilege then raise notice 'PASS: review: admin_review_solve is server only'; end $$;
do $$ begin perform * from solve_reviews; raise exception 'FAIL: solve_reviews readable';
exception when insufficient_privilege then raise notice 'PASS: review: verdicts hidden from users'; end $$;
reset role;
delete from solves where user_id = :F;
delete from participants where id = :FR;
delete from matches where id = :FM;

-- ---- registration: username from sign-up metadata ----
\set R1 '''a1000000-0000-0000-0000-0000000000a1'''
\set R2 '''a2000000-0000-0000-0000-0000000000a2'''
\set R3 '''a3000000-0000-0000-0000-0000000000a3'''
reset role;
set role anon;
select username_available('Newbie_1') as free \gset
select not username_available('ALICE') and not username_available('x') as taken \gset
reset role;
\if :free \echo PASS: username_available says yes to a free valid name (as anon) \else \echo FAIL: availability (free) \endif
\if :taken \echo PASS: username_available rejects taken (any case) and invalid names \else \echo FAIL: availability (taken/invalid) \endif
insert into auth.users (id, raw_user_meta_data) values
  (:R1, '{"username": "Newbie_1"}'),
  (:R2, '{"username": "newbie_1"}'),   -- taken a moment ago (case-insensitive)
  (:R3, '{"username": "no"}');         -- invalid
select (select username from profiles where id = :R1) = 'Newbie_1' as ok \gset
\if :ok \echo PASS: sign-up metadata sets the username \else \echo FAIL: username from metadata \endif
select (select count(*) from profiles where id in (:R2, :R3) and username is null) = 2 as ok \gset
\if :ok \echo PASS: taken or invalid username still creates the account, without a username \else \echo FAIL: fallback profile \endif

-- ---- has_password: own account only ----
reset role;
update auth.users set encrypted_password = '$2a$10$abc' where id = :R1;   -- registered with a password
update auth.users set encrypted_password = '' where id = :R2;             -- Google-style: empty
set role authenticated;
select set_config('request.jwt.claim.sub', :R1, false);
select has_password() as p1 \gset
select set_config('request.jwt.claim.sub', :R2, false);
select not has_password() as p2 \gset
select set_config('request.jwt.claim.sub', :R3, false);
select not has_password() as p3 \gset
reset role;
\if :p1 \echo PASS: has_password true for a password account \else \echo FAIL: has_password (password) \endif
\if :p2 \echo PASS: has_password false for an empty password (Google sign-up) \else \echo FAIL: has_password (empty) \endif
\if :p3 \echo PASS: has_password false when no password was ever set \else \echo FAIL: has_password (null) \endif
set role anon;
do $$ begin perform has_password(); raise exception 'FAIL: anon can call has_password';
exception when insufficient_privilege then raise notice 'PASS: has_password is for signed-in users only'; end $$;
reset role;

-- ---- player_rank: established players rated above, any rank ----
\set K1 '''b1000000-0000-0000-0000-0000000000b1'''
\set K2 '''b2000000-0000-0000-0000-0000000000b2'''
\set K3 '''b3000000-0000-0000-0000-0000000000b3'''
\set K4 '''b4000000-0000-0000-0000-0000000000b4'''
reset role;
insert into auth.users (id, raw_user_meta_data) values
  (:K1, '{"username": "rank_top"}'), (:K2, '{"username": "rank_prov"}'), (:K3, '{"username": "rank_me"}'), (:K4, '{"username": "rank_new"}');
update profiles set rating = 9001, rd = 50, rating_updated_at = now() where id = :K1;   -- established, above everyone
update profiles set rating = 9002, rd = 350 where id = :K2;                             -- never rated: not counted
update profiles set rating = 8999, rd = 50, rating_updated_at = now() where id = :K3;
update profiles set rating = 9000, rd = 300, rating_updated_at = now() where id = :K4;  -- rated, provisional
set role anon;
select player_rank(:K1) = 1 and player_rank(:K3) = 3 and player_rank(:K2) = 1
   and player_rank('00000000-0000-0000-0000-00000000dead') is null as ok \gset
reset role;
\if :ok \echo PASS: player_rank counts listed players above (anon can call) \else \echo FAIL: player_rank \endif
begin;
create or replace function leaderboard_rd_cutoff() returns double precision language sql immutable as $$ select 110::double precision $$;
select player_rank(:K3) = 2 as ok \gset
rollback;
\if :ok \echo PASS: cutoff 110: player_rank skips provisional players \else \echo FAIL: player_rank cutoff \endif
delete from profiles where id in (:K1, :K2, :K3, :K4);
delete from auth.users where id in (:K1, :K2, :K3, :K4);

-- ---- account deletion ----
\set X '''de000000-0000-0000-0000-0000000000de'''
\set Y '''ad000000-0000-0000-0000-0000000000ad'''
\set PH '''00000000-0000-0000-0000-000000000000'''
reset role;
insert into auth.users (id, raw_user_meta_data) values (:X, '{"username": "leaving"}'), (:Y, '{"username": "staying"}');
-- a finished ranked match X (winner) vs Y, with both solves and rating history
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, winner, resolved_at)
  values ('de111111-0000-0000-0000-000000000001', 'R U', :X, :Y, 1500, 1500, 'resolved', :X, now());
insert into participants (id, match_id, user_id) values
  ('de222222-0000-0000-0000-000000000001', 'de111111-0000-0000-0000-000000000001', :X),
  ('de222222-0000-0000-0000-000000000002', 'de111111-0000-0000-0000-000000000001', :Y);
insert into solves (participant_id, match_id, user_id, scramble, time_ms, mode, moves) values
  ('de222222-0000-0000-0000-000000000001', 'de111111-0000-0000-0000-000000000001', :X, 'R U', 9000, 'ranked', '[]'),
  ('de222222-0000-0000-0000-000000000002', 'de111111-0000-0000-0000-000000000001', :Y, 'R U', 9900, 'ranked', '[]');
insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after) values
  (:X, 'de111111-0000-0000-0000-000000000001', 'win', 1500, 1662, 290),
  (:Y, 'de111111-0000-0000-0000-000000000001', 'loss', 1500, 1338, 290);
-- X's solo solve, an open match X created and started, and a room X hosts with Y in it
insert into solves (user_id, scramble, time_ms, mode) values (:X, 'F', 12000, 'solo');
insert into matches (id, scramble, player_a, rating_a) values ('de111111-0000-0000-0000-000000000002', 'L', :X, 1662);
insert into participants (match_id, user_id) values ('de111111-0000-0000-0000-000000000002', :X);
insert into rooms (id, code, host) values ('de333333-0000-0000-0000-000000000001', 'DELETE', :X);
insert into room_players (room_id, user_id) values ('de333333-0000-0000-0000-000000000001', :X), ('de333333-0000-0000-0000-000000000001', :Y);

set role authenticated; select set_config('request.jwt.claim.sub', :X, false);
do $$ begin perform delete_account(auth.uid()); raise exception 'FAIL: client can call delete_account';
exception when insufficient_privilege then raise notice 'PASS: delete_account is server-only'; end $$;
reset role; set role service_role;
select delete_account(:X);
reset role;
select (not exists (select 1 from auth.users where id = :X) and not exists (select 1 from profiles where id = :X)) as ok \gset
\if :ok \echo PASS: deletion removes the login and the profile \else \echo FAIL: login/profile remain \endif
select (select count(*) from solves where user_id = :X) = 0 and (select count(*) from rating_history where user_id = :X) = 0 as ok \gset
\if :ok \echo PASS: solo history and own rating history are gone \else \echo FAIL: personal data remains \endif
select (m.player_a = :PH and m.winner = :PH and exists (select 1 from solves s where s.match_id = m.id and s.user_id = :PH and s.time_ms = 9000)) as ok
  from matches m where m.id = 'de111111-0000-0000-0000-000000000001' \gset
\if :ok \echo PASS: finished match kept for the opponent, credited to the placeholder \else \echo FAIL: finished match \endif
select (select rating_after from rating_history where user_id = :Y) = 1338 as ok \gset
\if :ok \echo PASS: opponent rating history untouched \else \echo FAIL: opponent history \endif
select (select status from matches where id = 'de111111-0000-0000-0000-000000000002') = 'cancelled' as ok \gset
\if :ok \echo PASS: unfinished ranked match cancelled \else \echo FAIL: open match \endif
select not exists (select 1 from rooms where id = 'de333333-0000-0000-0000-000000000001') as ok \gset
\if :ok \echo PASS: rooms they hosted are gone \else \echo FAIL: hosted room remains \endif
set role authenticated; select set_config('request.jwt.claim.sub', :Y, false);
select (select count(*) from solves where match_id = 'de111111-0000-0000-0000-000000000001') = 2 as ok \gset
\if :ok \echo PASS: opponent still sees both solves (replay) \else \echo FAIL: opponent replay \endif
reset role;
set role anon;
select not exists (select 1 from leaderboard_all_time where user_id = :PH) as ok \gset
\if :ok \echo PASS: placeholder never shows on leaderboards \else \echo FAIL: placeholder listed \endif
reset role; set role service_role;
do $$ begin perform delete_account('00000000-0000-0000-0000-000000000000'); raise exception 'FAIL: placeholder deletable';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: the placeholder cannot be deleted'; end $$;
reset role;
-- a normal user delete (dashboard / admin API) still removes the profile via the trigger
insert into auth.users (id) values ('ab000000-0000-0000-0000-0000000000ab');
delete from auth.users where id = 'ab000000-0000-0000-0000-0000000000ab';
select not exists (select 1 from profiles where id = 'ab000000-0000-0000-0000-0000000000ab') as ok \gset
\if :ok \echo PASS: deleting a login still deletes its profile (trigger) \else \echo FAIL: orphan profile \endif

-- ---- function privileges ----
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
do $$ begin perform solve_submit(gen_random_uuid(), false, 1, 1, 1, 1, '[]', '{}'); raise exception 'FAIL: client can call solve_submit';
exception when insufficient_privilege then raise notice 'PASS: solve_submit is server-only'; end $$;
do $$ begin perform housekeeping(); raise exception 'FAIL: client can call housekeeping';
exception when insufficient_privilege then raise notice 'PASS: housekeeping is server-only'; end $$;
do $$ begin perform * from scrambles; raise exception 'FAIL: scrambles readable';
exception when insufficient_privilege then raise notice 'PASS: scramble pool hidden'; end $$;
select count(*) as lb from leaderboard_weekly \gset
\echo PASS: leaderboard_weekly queryable (:lb rows)
reset role;
select (provolatile = 's') as ok from pg_proc where proname = 'effective_rd' \gset
\if :ok \echo PASS #10: effective_rd is STABLE \else \echo FAIL #10 \endif
-- glicko vectors
select (round(r_new::numeric,2) = 1507.26 and round(rd_new::numeric,2) = 50.54) as ok from glicko2_update(1500,50,0.06,1500,50,1) \gset
\if :ok \echo PASS: Glicko vector established-equal win \else \echo FAIL: Glicko vector 1 \endif
select (round(r_new::numeric,2) = 1662.31 and round(rd_new::numeric,2) = 290.32) as ok from glicko2_update(1500,350,0.06,1500,350,1) \gset
\if :ok \echo PASS: Glicko vector new-player win \else \echo FAIL: Glicko vector 2 \endif
select (round(r_new::numeric,2) = 1511.06) as ok from glicko2_update(1500,50,0.06,1700,50,1) \gset
\if :ok \echo PASS: Glicko vector upset win \else \echo FAIL: Glicko vector 3 \endif
