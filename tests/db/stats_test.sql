\set ON_ERROR_STOP 1
\set QUIET 1
-- stats_percentiles: your place among accounts on solves, best, mean and time solving.
\set SA '''5a000000-1600-0000-0000-0000000000a1'''
\set SB '''5b000000-1600-0000-0000-0000000000b2'''
\set SC '''5c000000-1600-0000-0000-0000000000c3'''
\set SG '''5d000000-1600-0000-0000-0000000000d4'''
reset role;
begin; -- only these players' solves count; rolled back at the end
delete from solves;
insert into auth.users (id) values (:SA), (:SB), (:SC);
insert into auth.users (id, is_anonymous) values (:SG, true);
-- A: 3 solo (10s, 12s, DNF). B: 1 solo 8s, 1 daily 20s. C: 1 DNF only. Guest: 1 solo 5s.
insert into solves (user_id, scramble, time_ms, dnf, mode) values
  (:SA, 's', 10000, false, 'solo'), (:SA, 's', 12000, false, 'solo'), (:SA, 's', null, true, 'solo'),
  (:SB, 's', 8000, false, 'solo'), (:SB, 's', 20000, false, 'daily'),
  (:SC, 's', null, true, 'solo'),
  (:SG, 's', 5000, false, 'solo');

set role authenticated; select set_config('request.jwt.claim.sub', :SA, false) \gset
select stats_percentiles() = '{"solves": {"rank": 1, "of": 3}, "best": {"rank": 2, "of": 2},
  "mean": {"rank": 1, "of": 2}, "total": {"rank": 2, "of": 3}}'::jsonb as ok \gset
\if :ok \echo PASS: stats: ranks among accounts, all modes (guests left out) \else \echo FAIL: stats: all modes :ok \endif
select stats_percentiles('solo') = '{"solves": {"rank": 1, "of": 3}, "best": {"rank": 2, "of": 2},
  "mean": {"rank": 2, "of": 2}, "total": {"rank": 1, "of": 3}}'::jsonb as ok \gset
\if :ok \echo PASS: stats: one mode \else \echo FAIL: stats: one mode \endif
select stats_percentiles('daily') is null as ok \gset
\if :ok \echo PASS: stats: null where you have no solves \else \echo FAIL: stats: empty mode \endif

select set_config('request.jwt.claim.sub', :SC, false) \gset
select (p->'best') = 'null'::jsonb and (p->'mean') = 'null'::jsonb and p->'total' = '{"rank": 3, "of": 3}'::jsonb as ok
  from stats_percentiles() p \gset
\if :ok \echo PASS: stats: only DNFs: no best or mean, last on time \else \echo FAIL: stats: DNF-only \endif

select set_config('request.jwt.claim.sub', :SG, false) \gset
select stats_percentiles() is null as ok \gset
\if :ok \echo PASS: stats: guests are not ranked \else \echo FAIL: stats: guest \endif
reset role;
set role anon;
do $$ begin perform stats_percentiles(); raise exception 'FAIL: anon ran stats_percentiles';
exception when insufficient_privilege then raise notice 'PASS: stats: not for logged-out visitors'; end $$;
reset role;
rollback;
