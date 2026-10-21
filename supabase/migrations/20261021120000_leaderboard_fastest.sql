-- Adds the Fastest leaderboard (see supabase/schema.sql for the source of truth).
-- Fastest = best single from ranked solves that verified and carry no anti-cheat flags.
-- Deliberately NOT security_invoker: it must read solves.flags (hidden from clients) to
-- exclude flagged solves. It exposes only username, best time and solve count.
create view leaderboard_fastest as
  select p.id as user_id, p.username, b.best_ms, b.solves
  from profiles p
  join (select user_id, min(time_ms) as best_ms, count(*) as solves
          from solves
         where mode = 'ranked' and not dnf and time_ms is not null and cardinality(flags) = 0
         group by user_id) b on b.user_id = p.id
  where p.username is not null
  order by b.best_ms, p.username
  limit 100;

revoke all on leaderboard_fastest from anon, authenticated;
grant select on leaderboard_fastest to anon, authenticated;
