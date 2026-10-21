#!/usr/bin/env bash
# Both players submit at the same moment; the match must resolve exactly once.
set -euo pipefail
P="psql -X -q -tA -v ON_ERROR_STOP=1 -d vcl_test"
$P >/dev/null <<'SQL'
insert into auth.users (id) values ('dddddddd-0000-0000-0000-000000000004'),('eeeeeeee-0000-0000-0000-000000000005');
insert into matches (id, scramble, player_a, player_b, rating_a, rating_b, status, claimed_at)
 values ('11111111-1111-1111-1111-111111111111','F R U','dddddddd-0000-0000-0000-000000000004',
         'eeeeeeee-0000-0000-0000-000000000005',1500,1500,'both_claimed',now());
insert into participants (id, match_id, user_id) values
 ('22222222-2222-2222-2222-222222222221','11111111-1111-1111-1111-111111111111','dddddddd-0000-0000-0000-000000000004'),
 ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','eeeeeeee-0000-0000-0000-000000000005');
SQL
$P -c "begin; select solve_submit('22222222-2222-2222-2222-222222222221', false, 10000, 50, 40, 1000, '[]', '{}'); select pg_sleep(2); commit;" >/dev/null &
sleep 0.5
$P -c "select solve_submit('22222222-2222-2222-2222-222222222222', false, 11000, 50, 40, 1000, '[]', '{}');" >/dev/null
wait
r=$($P -c "select status || ':' || (select count(*) from rating_history where match_id = m.id) from matches m where id = '11111111-1111-1111-1111-111111111111'")
if [ "$r" = "resolved:2" ]; then echo "PASS: concurrent submits resolve exactly once"; else echo "FAIL: concurrent submits ($r)"; fi
