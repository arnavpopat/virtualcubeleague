\set ON_ERROR_STOP 1
\set QUIET 1
-- Ghost matches (new_docs/SPEC_2.md § 12). Runs after security_test.sql with its own players,
-- all rated 8000 so nothing from the other tests is near them.
\set GA '''a0000000-6000-0000-0000-0000000000a1'''
\set GB '''b0000000-6000-0000-0000-0000000000b2'''
\set H  '''c0000000-6000-0000-0000-0000000000c3'''
\set F  '''d0000000-6000-0000-0000-0000000000d4'''
\set K  '''e0000000-6000-0000-0000-0000000000e5'''
\set L  '''f0000000-6000-0000-0000-0000000000f6'''
\set M  '''a1000000-6000-0000-0000-0000000000a7'''
\set N  '''b1000000-6000-0000-0000-0000000000b8'''
reset role;
insert into auth.users (id) values (:GA), (:GB), (:H), (:F), (:K), (:L), (:M), (:N);
update profiles set rating = 8000, rd = 80, rating_updated_at = now()
 where id in (:GA, :GB, :H, :F, :K, :L, :M);
update profiles set rating = 6000, rd = 80, rating_updated_at = now() where id = :N;
update profiles set username = 'gina' where id = :GA;
insert into scrambles (scramble) select 'L D B' || g from generate_series(1, 30) g;

-- Ghost material: gina beats gabe in a normal ranked match.
set role authenticated; select set_config('request.jwt.claim.sub', :GA, false) \gset
select ranked_enqueue() as m0 \gset
select (ghost_solve_id is null) as ok from my_matches where id = :'m0' \gset
\if :ok \echo PASS: ghost: no ghost material yet -> fresh scramble \else \echo FAIL: ghost: unexpected ghost \endif
select participant_id as pa0 from match_start(:'m0') \gset
select set_config('request.jwt.claim.sub', :GB, false) \gset
select ranked_enqueue() = :'m0' as ok \gset
select participant_id as pb0 from match_start(:'m0') \gset
reset role; set role service_role;
select solve_submit(:'pa0', false, 9000, 50, 40, 1000, '[]', '{}') is not null as x \gset
select solve_submit(:'pb0', false, 9500, 50, 40, 1000, '[]', '{}') is not null as x \gset
reset role;
select scramble as s0 from matches where id = :'m0' \gset

-- H gets a ghost match on that scramble.
set role authenticated; select set_config('request.jwt.claim.sub', :H, false) \gset
select ranked_enqueue() as mh \gset
reset role;
select (ghost_solve_id is not null and scramble = :'s0' and ghost_rating = 8000 and status = 'open') as ok
  from matches where id = :'mh' \gset
\if :ok \echo PASS: ghost: no open match -> ghost match on a resolved scramble \else \echo FAIL: ghost match not created \endif
set role authenticated; select set_config('request.jwt.claim.sub', :H, false) \gset
select participant_id as ph from match_start(:'mh') \gset
select count(*) = 0 as ok from solves where id = (select ghost_solve_id from my_matches where id = :'mh') \gset
\if :ok \echo PASS: ghost: ghost solve hidden before finishing \else \echo FAIL: ghost solve visible early \endif
reset role; set role service_role;
select solve_submit(:'ph', false, 7000, 60, 50, 3000, '[]', '{}') is not null as x \gset
reset role; set role authenticated; select set_config('request.jwt.claim.sub', :H, false) \gset
select count(*) = 1 as ok from solves where id = (select ghost_solve_id from my_matches where id = :'mh') \gset
\if :ok \echo PASS: ghost: ghost solve visible after finishing (instant result + replay) \else \echo FAIL: ghost solve not visible \endif
select set_config('request.jwt.claim.sub', :GB, false) \gset
select count(*) = 0 as ok from solves where id = (select ghost_solve_id from matches where id = :'mh') and user_id <> auth.uid() \gset
\if :ok \echo PASS: ghost: other players cannot read the ghost solve through the match \else \echo FAIL: ghost solve leak \endif
reset role;
select (status = 'open') as ok from matches where id = :'mh' \gset
\if :ok \echo PASS: ghost: match stays open for a real opponent \else \echo FAIL: ghost match closed early \endif

-- One live match per scramble.
do $$ begin
  insert into matches (scramble, player_a, rating_a)
    values ((select scramble from matches where status = 'open' and ghost_solve_id is not null limit 1),
            'a0000000-6000-0000-0000-0000000000a1', 8000);
  raise exception 'FAIL: two live matches on one scramble';
exception when unique_violation then raise notice 'PASS: ghost: one live match per scramble';
end $$;

-- A real opponent claims H's match: normal two-sided result, ghost ignored.
set role authenticated; select set_config('request.jwt.claim.sub', :F, false) \gset
select ranked_enqueue() = :'mh' as ok \gset
\if :ok \echo PASS: ghost: real opponent preferred (claims the ghost match) \else \echo FAIL: real opponent skipped \endif
select participant_id as pf from match_start(:'mh') \gset
reset role; set role service_role;
select solve_submit(:'pf', false, 13000, 60, 50, 3000, '[]', '{}') is not null as x \gset
reset role;
select (status = 'resolved' and not resolved_vs_ghost and winner = :H
        and (select count(*) from rating_history where match_id = :'mh') = 2) as ok from matches where id = :'mh' \gset
\if :ok \echo PASS: ghost: a real claim resolves normally (two-sided, rated) \else \echo FAIL: ghost: real claim resolution \endif

-- K gets a ghost; nobody claims it in 24h -> rated, one-sided, vs the ghost.
set role authenticated; select set_config('request.jwt.claim.sub', :K, false) \gset
select ranked_enqueue() as mk \gset
select participant_id as pk from match_start(:'mk') \gset
reset role; set role service_role;
select solve_submit(:'pk', false, 6000, 60, 50, 3000, '[]', '{}') is not null as x \gset
reset role;
select s.user_id as ghost_user from matches m join solves s on s.id = m.ghost_solve_id where m.id = :'mk' \gset
select rating as ghost_before from profiles where id = :'ghost_user' \gset
update matches set created_at = now() - interval '25 hours' where id = :'mk';
set role service_role; select housekeeping(); reset role;
select (status = 'resolved' and resolved_vs_ghost and winner = :K) as ok from matches where id = :'mk' \gset
\if :ok \echo PASS: ghost: unclaimed ghost match resolves rated after 24h \else \echo FAIL: ghost: 24h resolution \endif
select (rating > 8000 and wins = 1) as ok from profiles where id = :K \gset
\if :ok \echo PASS: ghost: the live player rating moves \else \echo FAIL: ghost: live player rating \endif
select (rating = :ghost_before) as ok from profiles where id = :'ghost_user' \gset
\if :ok \echo PASS: ghost: the ghost player rating never changes \else \echo FAIL: ghost: ghost player rating changed \endif
select (count(*) = 1) as ok from rating_history where match_id = :'mk' \gset
\if :ok \echo PASS: ghost: one rating_history row (one-sided) \else \echo FAIL: ghost: rating_history rows \endif

-- L DNFs a ghost match: a loss to the ghost, not also to the virtual opponent.
set role authenticated; select set_config('request.jwt.claim.sub', :L, false) \gset
select ranked_enqueue() as ml \gset
reset role;
select (ghost_solve_id is not null) as ok from matches where id = :'ml' \gset
\if :ok \echo PASS: ghost: scramble reusable once its last match resolved \else \echo FAIL: ghost: no ghost for L \endif
set role authenticated; select set_config('request.jwt.claim.sub', :L, false) \gset
select participant_id as pl from match_start(:'ml') \gset
reset role; set role service_role;
select solve_submit(:'pl', true, null, 0, 0, null, '[]', '{}') is not null as x \gset
reset role;
update matches set created_at = now() - interval '25 hours' where id = :'ml';
set role service_role; select housekeeping(); reset role;
select (m.status = 'resolved' and m.resolved_vs_ghost and m.winner is null
        and (select count(*) from rating_history where match_id = :'ml') = 1
        and (select outcome from rating_history where match_id = :'ml') = 'loss'
        and (select losses from profiles where id = :L) = 1) as ok from matches m where m.id = :'ml' \gset
\if :ok \echo PASS: ghost: a DNF loses to the ghost, once \else \echo FAIL: ghost: DNF handling \endif

-- M's ghost solve disappears (its owner deleted it): the match ends as a normal bye.
set role authenticated; select set_config('request.jwt.claim.sub', :M, false) \gset
select ranked_enqueue() as mm \gset
select participant_id as pm from match_start(:'mm') \gset
reset role; set role service_role;
select solve_submit(:'pm', false, 7000, 60, 50, 3000, '[]', '{}') is not null as x \gset
reset role;
select ghost_solve_id as gs from matches where id = :'mm' \gset
delete from solves where id = :'gs';
select (ghost_solve_id is null) as ok from matches where id = :'mm' \gset
\if :ok \echo PASS: ghost: deleting the ghost solve clears the reference \else \echo FAIL: ghost: dangling ghost_solve_id \endif
update matches set created_at = now() - interval '25 hours' where id = :'mm';
set role service_role; select housekeeping(); reset role;
select (status = 'bye' and not resolved_vs_ghost
        and (select mode from solves where match_id = :'mm' and user_id = :M) = 'solo'
        and (select rating from profiles where id = :M) = 8000) as ok from matches where id = :'mm' \gset
\if :ok \echo PASS: ghost: a match whose ghost is gone ends as a normal bye \else \echo FAIL: ghost: bye fallback \endif

-- The deleted-player placeholder is never a ghost.
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, winner, resolved_at)
values ('a2000000-6000-0000-0000-0000000000a9', 'PLACEHOLDER GHOST', '00000000-0000-0000-0000-000000000000', :N,
        6000, 6000, 'resolved', '00000000-0000-0000-0000-000000000000', now());
insert into solves (match_id, user_id, scramble, time_ms, mode)
values ('a2000000-6000-0000-0000-0000000000a9', '00000000-0000-0000-0000-000000000000', 'PLACEHOLDER GHOST', 5000, 'ranked');
insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after)
values ('00000000-0000-0000-0000-000000000000', 'a2000000-6000-0000-0000-0000000000a9', 'win', 6000, 6010, 80);
update profiles set rating = 6000 where id = :N;
insert into auth.users (id) values ('b2000000-6000-0000-0000-0000000000ba');
update profiles set rating = 6000, rd = 80, rating_updated_at = now() where id = 'b2000000-6000-0000-0000-0000000000ba';
set role authenticated; select set_config('request.jwt.claim.sub', 'b2000000-6000-0000-0000-0000000000ba', false) \gset
select ranked_enqueue() as mn \gset
reset role;
select (ghost_solve_id is null and scramble <> 'PLACEHOLDER GHOST') as ok from matches where id = :'mn' \gset
\if :ok \echo PASS: ghost: deleted players are never ghosts \else \echo FAIL: ghost: placeholder used as ghost \endif

-- Server only.
set role authenticated; select set_config('request.jwt.claim.sub', :K, false) \gset
do $$ begin perform resolve_vs_ghost(gen_random_uuid()); raise exception 'FAIL: client can call resolve_vs_ghost';
exception when insufficient_privilege then raise notice 'PASS: ghost: resolve_vs_ghost is server-only'; end $$;
reset role;
