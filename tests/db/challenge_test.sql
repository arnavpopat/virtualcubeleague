\set ON_ERROR_STOP 1
\set QUIET 1
-- Challenge links (new_docs/SPEC_2.md § 11.2). Own players, rated 9000 so the ghost check
-- below can't pick up anything from the other files.
\set CA '''ca000000-1500-0000-0000-0000000000a1'''
\set CB '''cb000000-1500-0000-0000-0000000000b2'''
\set CK '''cc000000-1500-0000-0000-0000000000c3'''
\set CG '''c9000000-1500-0000-0000-0000000000d4'''
\set CH '''ce000000-1500-0000-0000-0000000000e5'''
\set CZ '''cf000000-1500-0000-0000-0000000000f6'''
reset role;
insert into auth.users (id) values (:CA), (:CB), (:CK), (:CH), (:CZ);
insert into auth.users (id, is_anonymous) values (:CG, true);
update profiles set username = 'cara' where id = :CA;
update profiles set username = 'cbob' where id = :CB;
update profiles set username = 'ckai' where id = :CK;
update profiles set rating = 9000, rd = 80, rating_updated_at = now() where id in (:CA, :CB, :CH, :CZ);
insert into scrambles (scramble) select 'F U L' || g from generate_series(1, 20) g;

-- cara beats cbob in a resolved ranked match (her solve: 9.00)
set role authenticated; select set_config('request.jwt.claim.sub', :CA, false) \gset
select ranked_enqueue() as m0 \gset
select participant_id as pa from match_start(:'m0') \gset
select set_config('request.jwt.claim.sub', :CB, false) \gset
select ranked_enqueue() = :'m0' as x \gset
select participant_id as pb from match_start(:'m0') \gset
reset role; set role service_role;
select solve_submit(:'pa', false, 9000, 50, 40, 1000, '[]', '{}') is not null as x \gset
select solve_submit(:'pb', false, 9500, 50, 40, 1000, '[]', '{}') is not null as x \gset
reset role;
select id as sa from solves where match_id = :'m0' and user_id = :CA \gset
select scramble as s0 from matches where id = :'m0' \gset

-- ---- creating ----
set role authenticated; select set_config('request.jwt.claim.sub', :CA, false) \gset
select challenge_create(:'sa') as code \gset
select (:'code' ~ '^[A-HJKMNP-Z2-9]{8}$') as ok \gset
\if :ok \echo PASS: challenge: created from a resolved ranked solve (8-character code) \else \echo FAIL: challenge: code format \endif
select (challenge_create(:'sa') = :'code') as ok \gset
\if :ok \echo PASS: challenge: the same solve gets the same link back \else \echo FAIL: challenge: duplicate link \endif
select set_config('request.jwt.claim.sub', :CB, false) \gset
do $$ begin perform challenge_create((select id from solves where user_id = 'ca000000-1500-0000-0000-0000000000a1' limit 1));
  raise exception 'FAIL: challenged with someone else''s solve';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: only your own solves (%)', sqlerrm; end $$;
reset role;
-- an open ranked match's scramble is still in play; a DNF can't be a target
insert into matches (id, scramble, player_a, rating_a) values ('a3000000-1500-0000-0000-0000000000a3', 'OPEN SCR', :CA, 9000);
insert into solves (id, match_id, user_id, scramble, time_ms, mode)
values ('a4000000-1500-0000-0000-0000000000a4', 'a3000000-1500-0000-0000-0000000000a3', :CA, 'OPEN SCR', 8000, 'ranked');
insert into solves (id, user_id, scramble, dnf, mode) values ('a5000000-1500-0000-0000-0000000000a5', :CA, 'SOLO DNF', true, 'solo');
insert into solves (id, user_id, scramble, time_ms, mode) values ('a6000000-1500-0000-0000-0000000000a6', :CA, 'SOLO OK', 12000, 'solo');
set role authenticated; select set_config('request.jwt.claim.sub', :CA, false) \gset
do $$ begin perform challenge_create('a4000000-1500-0000-0000-0000000000a4'); raise exception 'FAIL: open match shared';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: an open ranked match is still in play'; end $$;
do $$ begin perform challenge_create('a5000000-1500-0000-0000-0000000000a5'); raise exception 'FAIL: DNF shared';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: never a DNF'; end $$;
select challenge_create('a6000000-1500-0000-0000-0000000000a6') is not null as ok \gset
\if :ok \echo PASS: challenge: solo solves are fine \else \echo FAIL: challenge: solo \endif
-- today's daily is in play; a past day's isn't
reset role;
insert into daily_events (id, day, kind, number, scrambles, starts_at, ends_at) values
  ('a7000000-1500-0000-0000-0000000000a7', '2000-01-01', 'scramble', 77001, '{OLD DAILY}', '2000-01-01', '2000-01-02'),
  ('a8000000-1500-0000-0000-0000000000a8', '2000-01-02', 'scramble', 77002, '{LIVE DAILY}', now() - interval '1 hour', now() + interval '1 hour');
insert into solves (id, user_id, scramble, time_ms, mode, daily_event_id, attempt_idx) values
  ('a9000000-1500-0000-0000-0000000000a9', :CA, 'OLD DAILY', 11000, 'daily', 'a7000000-1500-0000-0000-0000000000a7', 0),
  ('aa000000-1500-0000-0000-0000000000aa', :CA, 'LIVE DAILY', 11000, 'daily', 'a8000000-1500-0000-0000-0000000000a8', 0);
set role authenticated; select set_config('request.jwt.claim.sub', :CA, false) \gset
do $$ begin perform challenge_create('aa000000-1500-0000-0000-0000000000aa'); raise exception 'FAIL: live daily shared';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: today''s daily scramble is still in play'; end $$;
select challenge_create('a9000000-1500-0000-0000-0000000000a9') is not null as ok \gset
\if :ok \echo PASS: challenge: a past day daily solve is fine \else \echo FAIL: challenge: past daily \endif
reset role;

-- ---- the landing page and secrecy ----
set role anon;
select (creator_username = 'cara' and creator_time_ms = 9000 and attempts = 0 and not expired) as ok from challenge_info(:'code') \gset
\if :ok \echo PASS: challenge: landing info is public (logged out) \else \echo FAIL: challenge: challenge_info \endif
do $$ begin perform * from challenges; raise exception 'FAIL: challenges readable';
exception when insufficient_privilege then raise notice 'PASS: challenge: the table (and its scramble) is hidden'; end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub', :CK, false) \gset
do $$ begin perform scramble from challenges; raise exception 'FAIL: challenge scramble readable';
exception when insufficient_privilege then raise notice 'PASS: challenge: scramble hidden from signed-in users'; end $$;

-- ---- taking it ----
select participant_id as pk, scramble as sk from challenge_start(:'code') \gset
select (:'sk' = :'s0') as ok \gset
\if :ok \echo PASS: challenge: start reveals the scramble \else \echo FAIL: challenge: scramble \endif
select count(*) = 0 as ok from solves where id = :'sa' \gset
\if :ok \echo PASS: challenge: the target solve is hidden until you finish \else \echo FAIL: challenge: target visible early \endif
reset role; set role service_role;
select solve_submit(:'pk', false, 8000, 60, 50, 3000, '[]', '{}') is not null as x \gset
reset role;
select (mode = 'challenge' and challenge_id is not null and not dnf) as ok from solves where participant_id = :'pk' \gset
\if :ok \echo PASS: challenge: attempt recorded as a challenge solve \else \echo FAIL: challenge: solve row \endif
select (best_single_ms is null) as ok from profiles where id = :CK \gset
\if :ok \echo PASS: challenge: challenge solves do not count toward best single \else \echo FAIL: challenge: best single \endif
set role authenticated; select set_config('request.jwt.claim.sub', :CK, false) \gset
select count(*) = 1 as ok from solves where id = :'sa' \gset
\if :ok \echo PASS: challenge: after finishing, the target solve can be replayed \else \echo FAIL: challenge: target hidden \endif
select (count(*) = 2 and min(rank) = 1 and bool_or(is_creator)) as ok from challenge_results(:'code') \gset
\if :ok \echo PASS: challenge: results list the creator and the challenger \else \echo FAIL: challenge: results \endif
select (name = 'ckai' and rank = 1) as ok from challenge_results(:'code') where not is_creator \gset
\if :ok \echo PASS: challenge: faster challenger ranks first \else \echo FAIL: challenge: ranking \endif
select set_config('vcl.code', :'code', false) \gset
do $$ begin perform * from challenge_start(current_setting('vcl.code')); raise exception 'FAIL: challenge retried';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: one attempt per person (%)', sqlerrm; end $$;
-- creator and players who saw the scramble are blocked
select set_config('request.jwt.claim.sub', :CA, false) \gset
do $$ begin perform * from challenge_start(current_setting('vcl.code')); raise exception 'FAIL: creator took own challenge';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: not your own'; end $$;
select set_config('request.jwt.claim.sub', :CB, false) \gset
do $$ begin perform * from challenge_start(current_setting('vcl.code')); raise exception 'FAIL: seen scramble allowed';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: blocked if you already saw the scramble (%)', sqlerrm; end $$;
-- the creator sees attempts; strangers don't
select set_config('request.jwt.claim.sub', :CA, false) \gset
select count(*) = 1 as ok from solves where challenge_id is not null and user_id = :CK \gset
\if :ok \echo PASS: challenge: the creator can replay attempts \else \echo FAIL: challenge: creator cannot see attempts \endif
select set_config('request.jwt.claim.sub', :CH, false) \gset
select count(*) = 0 as ok from solves where challenge_id is not null and user_id = :CK \gset
\if :ok \echo PASS: challenge: strangers cannot read attempts \else \echo FAIL: challenge: attempts leak \endif

-- ---- guests can take challenges; inspection is enforced ----
select set_config('request.jwt.claim.sub', :CG, false) \gset
select participant_id as pg from challenge_start(:'code') \gset
reset role;
update participants set started_at = now() - interval '45 seconds' where id = :'pg';
set role service_role; select solve_submit(:'pg', false, 9000, 50, 40, 1000, '[]', '{}') is not null as x \gset reset role;
select (dnf and 'INSPECTION' = any(flags)) as ok from solves where participant_id = :'pg' \gset
\if :ok \echo PASS: challenge: guests can play; inspection enforced \else \echo FAIL: challenge: guest / inspection \endif
set role anon;
select (name ~ '^Guest [0-9]{4}$' and dnf) as ok from challenge_results(:'code') where is_guest \gset
\if :ok \echo PASS: challenge: guests listed as Guest NNNN, DNF last \else \echo FAIL: challenge: guest result \endif
reset role;

-- ---- expired ----
update challenges set expires_at = now() - interval '1 second' where code = :'code';
set role authenticated; select set_config('request.jwt.claim.sub', :CH, false) \gset
do $$ begin perform * from challenge_start(current_setting('vcl.code')); raise exception 'FAIL: expired challenge taken';
exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'PASS: challenge: expired links can''t be taken'; end $$;
reset role;
update challenges set expires_at = now() + interval '30 days' where code = :'code';

-- ---- a scramble shared through a challenge is never a ghost ----
set role authenticated; select set_config('request.jwt.claim.sub', :CZ, false) \gset
select ranked_enqueue() as mz \gset
reset role;
select (ghost_solve_id is null or scramble <> :'s0') as ok from matches where id = :'mz' \gset
\if :ok \echo PASS: challenge: a challenged scramble is never used as a ghost \else \echo FAIL: challenge: public scramble became a ghost \endif

-- ---- account deletion ----
set role service_role; select delete_account(:CK); reset role;
select (select count(*) from solves where user_id = :CK) = 0
   and (select count(*) from challenges where code = :'code') = 1 as ok \gset
\if :ok \echo PASS: challenge: deleting a challenger removes only their attempt \else \echo FAIL: challenge: challenger deletion \endif
set role service_role; select delete_account(:CA); reset role;
select (select count(*) from challenges where creator = :CA) = 0
   and (select count(*) from solves where challenge_id is not null and user_id = :CG) = 0 as ok \gset
\if :ok \echo PASS: challenge: deleting the creator removes their challenges and the attempts on them \else \echo FAIL: challenge: creator deletion \endif
