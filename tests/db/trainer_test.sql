\set ON_ERROR_STOP 1
\set QUIET 1
-- Trainer tables (new_docs/SPEC_2.md § 3, blueprint 0002). Own players.
\set TA '''7a000000-1200-0000-0000-0000000000a1'''
\set TB '''7b000000-1200-0000-0000-0000000000b2'''
reset role;
insert into auth.users (id) values (:TA), (:TB);

set role authenticated; select set_config('request.jwt.claim.sub', :TA, false) \gset
insert into trainer_attempts (user_id, case_set, case_id, time_ms, moves) values (auth.uid(), 'pll', 'PLL-Ua', 1800, 12);
insert into trainer_attempts (user_id, case_set, case_id, time_ms, moves, success) values (auth.uid(), 'pll', 'PLL-Ua', 2600, 14, false);
\echo PASS: trainer: own attempts can be written directly
do $$ begin
  insert into trainer_attempts (user_id, case_set, case_id, time_ms, moves)
    values ('7b000000-1200-0000-0000-0000000000b2', 'pll', 'PLL-Ua', 1000, 10);
  raise exception 'FAIL: inserted attempt for another user';
exception when insufficient_privilege then raise notice 'PASS: trainer: cannot write attempts for others'; end $$;
do $$ begin
  insert into trainer_attempts (user_id, case_set, case_id, time_ms, moves) values (auth.uid(), 'pll', 'X', -5, 1);
  raise exception 'FAIL: negative time accepted';
exception when check_violation then raise notice 'PASS: trainer: time bounds enforced'; end $$;
do $$ begin
  insert into trainer_attempts (user_id, case_set, case_id, time_ms, moves) values (auth.uid(), 'zbll', 'X', 5, 1);
  raise exception 'FAIL: unknown set accepted';
exception when check_violation then raise notice 'PASS: trainer: only known case sets'; end $$;
select (attempts = 2 and best_ms = 1800 and fail_rate = 0.5) as ok from trainer_case_stats where case_id = 'PLL-Ua' \gset
\if :ok \echo PASS: trainer: trainer_case_stats aggregates \else \echo FAIL: trainer: stats \endif

insert into trainer_case_prefs (user_id, case_set, case_id, status) values (auth.uid(), 'pll', 'PLL-Ua', 'learned')
  on conflict (user_id, case_set, case_id) do update set status = excluded.status, updated_at = now();
select (status = 'learned') as ok from trainer_case_prefs where case_id = 'PLL-Ua' \gset
\if :ok \echo PASS: trainer: learning status upsert (own) \else \echo FAIL: trainer: status \endif
do $$ begin
  update trainer_case_prefs set alg = 'R U R''' where user_id = auth.uid();
  raise exception 'FAIL: client wrote an unvalidated alg';
exception when insufficient_privilege then raise notice 'PASS: trainer: custom algs are server-written only'; end $$;
do $$ begin
  insert into trainer_case_prefs (user_id, case_set, case_id, alg) values (auth.uid(), 'pll', 'PLL-Ub', 'R U');
  raise exception 'FAIL: client inserted an alg';
exception when insufficient_privilege then raise notice 'PASS: trainer: alg not insertable by clients'; end $$;

select set_config('request.jwt.claim.sub', :TB, false) \gset
select (select count(*) from trainer_attempts) = 0 and (select count(*) from trainer_case_prefs) = 0
   and (select count(*) from trainer_case_stats) = 0 as ok \gset
\if :ok \echo PASS: trainer: other players cannot read your attempts, prefs or stats \else \echo FAIL: trainer: leak \endif
reset role;
set role anon;
do $$ begin perform * from trainer_attempts; raise exception 'FAIL: anon reads attempts';
exception when insufficient_privilege then raise notice 'PASS: trainer: nothing for logged-out visitors'; end $$;
reset role;

set role service_role; select delete_account(:TA); reset role;
select (select count(*) from trainer_attempts where user_id = :TA) = 0
   and (select count(*) from trainer_case_prefs where user_id = :TA) = 0 as ok \gset
\if :ok \echo PASS: trainer: deleting an account removes its trainer data \else \echo FAIL: trainer: deletion \endif
