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

# Two players claim the same open match at once: exactly one gets it (FOR UPDATE SKIP LOCKED),
# the other gets a new match instead of waiting or double-claiming.
$P >/dev/null <<'SQL'
insert into auth.users (id) values ('f0000000-0000-0000-0000-00000000000f'),('f1000000-0000-0000-0000-00000000001f'),('f2000000-0000-0000-0000-00000000002f');
update scrambles set used = false;
-- Real-opponent matchmaking only: keep the match resolved above out of the ghost window.
update matches set resolved_at = now() - interval '91 days' where status = 'resolved';
insert into matches (id, scramble, player_a, rating_a) values ('33333333-0000-0000-0000-000000000003','U R2','f0000000-0000-0000-0000-00000000000f',1500);
insert into participants (match_id, user_id) values ('33333333-0000-0000-0000-000000000003','f0000000-0000-0000-0000-00000000000f');
SQL
claim() { $P -c "begin; set local role authenticated; select set_config('request.jwt.claim.sub', '$1', true); select 'MATCH:' || ranked_enqueue(); select pg_sleep($2); commit;" | sed -n 's/^MATCH://p'; }
tmp=$(mktemp)
claim f1000000-0000-0000-0000-00000000001f 2 > "$tmp" &
sleep 0.5
c2=$(claim f2000000-0000-0000-0000-00000000002f 0)
wait
c1=$(cat "$tmp"); rm -f "$tmp"
target=33333333-0000-0000-0000-000000000003
if [ "$c1" = "$target" ] && [ "$c2" != "$target" ] && [ -n "$c2" ]; then
  echo "PASS: concurrent claims: one claims, the other gets a new match"
else
  echo "FAIL: concurrent claims (c1=$c1 c2=$c2)"
fi
