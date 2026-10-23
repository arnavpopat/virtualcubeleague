\set ON_ERROR_STOP 1
\set QUIET 1
-- Premium (Phase 10): analysis readable only with premium, premium set only by the server
-- (billing_sync, from the Stripe webhook), billing hidden, Supporter badge, account deletion.
\set PA '''9a000000-1700-0000-0000-0000000000a1'''
\set PB '''9b000000-1700-0000-0000-0000000000b2'''
\set PC '''9c000000-1700-0000-0000-0000000000c3'''
\set M1 '''9d000000-1700-0000-0000-0000000000d4'''
reset role;
insert into auth.users (id) values (:PA), (:PB), (:PC);
update profiles set username = 'prem_a', rd = 50, rating_updated_at = now() where id = :PA;
update profiles set username = 'prem_b' where id = :PB;
-- A beat B in a resolved ranked match; C has a solo solve. The server analyzed all three.
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, winner, resolved_at)
values (:M1, 'PREM SCR', :PA, :PB, 1500, 1500, 'resolved', :PA, now());
insert into solves (id, match_id, user_id, scramble, time_ms, mode) values
  ('9e000000-1700-0000-0000-0000000000a1', :M1, :PA, 'PREM SCR', 9000, 'ranked'),
  ('9e000000-1700-0000-0000-0000000000b2', :M1, :PB, 'PREM SCR', 11000, 'ranked'),
  ('9e000000-1700-0000-0000-0000000000b3', null, :PB, 'PREM SOLO', 12000, 'solo'),
  ('9e000000-1700-0000-0000-0000000000c3', null, :PC, 'PREM SOLO', 13000, 'solo');
insert into solve_analysis (solve_id, user_id, method, cross_face, cross_ms, oll_case, pll_case)
select id, user_id, 'cfop', 3, 1500, 'OLL-27', 'PLL-T' from solves where id::text like '9e000000-1700%';

set role authenticated; select set_config('request.jwt.claim.sub', :PA, false) \gset
select count(*) = 0 as ok from solve_analysis \gset
\if :ok \echo PASS: premium: a free player reads no analysis \else \echo FAIL: premium: free player reads analysis \endif
select (analyzed_solves = 1 and not premium) as ok from analysis_teaser() \gset
\if :ok \echo PASS: premium: the teaser gives counts only \else \echo FAIL: premium: teaser \endif
do $$ begin
  update profiles set premium_until = now() + interval '1 year' where id = auth.uid();
  raise exception 'FAIL: client set premium_until';
exception when insufficient_privilege then raise notice 'PASS: premium: premium_until is not client-writable'; end $$;
do $$ begin perform * from billing; raise exception 'FAIL: billing readable';
exception when insufficient_privilege then raise notice 'PASS: premium: billing is hidden'; end $$;
do $$ begin perform billing_sync(auth.uid(), 'cus_x', 'sub_x', 'active', now() + interval '1 year');
  raise exception 'FAIL: client ran billing_sync';
exception when insufficient_privilege then raise notice 'PASS: premium: only the server runs billing_sync'; end $$;
reset role;

-- The webhook: an active subscription gives premium until the period ends, plus 3 days.
set role service_role;
select billing_sync(:PA, 'cus_test_a', 'sub_test_a', 'active', now() + interval '30 days')
       between now() + interval '33 days' - interval '1 minute' and now() + interval '33 days' as ok \gset
reset role;
\if :ok \echo PASS: premium: active subscription = premium until period end + 3 days \else \echo FAIL: premium: grace \endif
select has_premium(:PA) and (select status = 'active' and stripe_customer_id = 'cus_test_a' from billing where user_id = :PA) as ok \gset
\if :ok \echo PASS: premium: billing row stored, has_premium true \else \echo FAIL: premium: billing row \endif
select supporter as ok from leaderboard_all_time where user_id = :PA \gset
\if :ok \echo PASS: premium: Supporter on the leaderboard \else \echo FAIL: premium: supporter flag \endif

set role authenticated; select set_config('request.jwt.claim.sub', :PA, false) \gset
select count(*) = 2 and bool_and(solve_id in ('9e000000-1700-0000-0000-0000000000a1', '9e000000-1700-0000-0000-0000000000b2')) as ok
  from solve_analysis \gset
\if :ok \echo PASS: premium: own and resolved opponent analysis, nobody else \else \echo FAIL: premium: analysis visibility \endif
reset role;

-- Payment retrying keeps premium; cancelling ends it; a never-paid checkout never starts it.
set role service_role;
select billing_sync(:PA, null, 'sub_test_a', 'past_due', now() + interval '30 days') > now() as ok \gset
reset role;
\if :ok \echo PASS: premium: past_due keeps premium (Stripe is retrying) \else \echo FAIL: premium: past_due \endif
select stripe_customer_id = 'cus_test_a' as ok from billing where user_id = :PA \gset
\if :ok \echo PASS: premium: customer id kept when not resent \else \echo FAIL: premium: customer id lost \endif
set role service_role;
select billing_sync(:PA, 'cus_test_a', 'sub_test_a', 'canceled', now() + interval '30 days') <= now() as ok \gset
reset role;
\if :ok \echo PASS: premium: canceled ends premium now \else \echo FAIL: premium: cancel \endif
set role authenticated; select set_config('request.jwt.claim.sub', :PA, false) \gset
select count(*) = 0 as ok from solve_analysis \gset
\if :ok \echo PASS: premium: no analysis once premium ends \else \echo FAIL: premium: expired still reads \endif
reset role;
set role service_role;
select billing_sync(:PC, 'cus_test_c', 'sub_test_c', 'incomplete', now() + interval '30 days') <= now() as ok \gset
reset role;
\if :ok \echo PASS: premium: an unpaid checkout gives no premium \else \echo FAIL: premium: incomplete \endif
select not has_premium(:PC) and not has_premium(null) as ok \gset
\if :ok \echo PASS: premium: has_premium false for non-premium and unknown \else \echo FAIL: premium: has_premium \endif

-- Backfill: only finished solves with a move log and no analysis; server only.
reset role;
insert into solves (id, user_id, scramble, time_ms, mode, moves) values
  ('9f000000-1700-0000-0000-0000000000c1', :PC, 'BACKLOG', 9000, 'solo', '[{"m": "R", "t": 0}]'),
  ('9f000000-1700-0000-0000-0000000000c2', :PC, 'BACKLOG', 9000, 'solo', '[]');
insert into solves (id, user_id, scramble, dnf, mode, moves) values
  ('9f000000-1700-0000-0000-0000000000c3', :PC, 'BACKLOG', true, 'solo', '[{"m": "R", "t": 0}]');
set role service_role;
select array_agg(id) = array['9f000000-1700-0000-0000-0000000000c1']::uuid[] as ok
  from analysis_backlog(1000) where scramble = 'BACKLOG' \gset
reset role;
\if :ok \echo PASS: premium: backlog = finished, logged, unanalyzed solves \else \echo FAIL: premium: backlog \endif
set role authenticated; select set_config('request.jwt.claim.sub', :PC, false) \gset
do $$ begin perform analysis_backlog(10); raise exception 'FAIL: client read the backlog';
exception when insufficient_privilege then raise notice 'PASS: premium: backlog is server only'; end $$;
reset role;

-- Deleting B: the ranked solve stays for A with the placeholder, and so does its analysis.
set role service_role; select delete_account(:PB); reset role;
select (select user_id from solve_analysis where solve_id = '9e000000-1700-0000-0000-0000000000b2') = '00000000-0000-0000-0000-000000000000'
   and not exists (select 1 from solve_analysis where solve_id = '9e000000-1700-0000-0000-0000000000b3') as ok \gset
\if :ok \echo PASS: premium: deletion keeps ranked analysis with the placeholder, drops the rest \else \echo FAIL: premium: deletion \endif
set role service_role; select delete_account(:PA); reset role;
select not exists (select 1 from billing where user_id = :PA) as ok \gset
\if :ok \echo PASS: premium: deleting an account removes its billing row \else \echo FAIL: premium: billing left behind \endif
