-- Rating and This week boards list everyone who has played ranked, for now: one cutoff
-- function (351 = everyone; set it back to 110 for established players only).

-- Who the Rating and This week boards list (and player_rank counts): players with at least
-- one rated match whose effective RD is below this. effective_rd never exceeds 350, so 351
-- lists everyone who has played ranked; 110 lists established players only (docs/RATING.md).
-- To change it, edit this and add a migration that replaces just this function.
create or replace function leaderboard_rd_cutoff() returns double precision
language sql immutable as $$ select 351::double precision $$;

create or replace function player_rank(p_user uuid) returns int
language sql stable set search_path = public as $$
  select 1 + (select count(*)::int from profiles o
               where o.id <> me.id and o.username is not null
                 and o.rating_updated_at is not null
                 and effective_rd(o.rd, o.rating_updated_at) < leaderboard_rd_cutoff() and o.rating > me.rating)
    from profiles me where me.id = p_user;
$$;

create or replace view leaderboard_all_time with (security_invoker = true) as
  select id as user_id, username, rating, rd, wins, losses, draws, best_single_ms,
         coalesce(premium_until > now(), false) as supporter
  from profiles
  where username is not null and rating_updated_at is not null
    and effective_rd(rd, rating_updated_at) < leaderboard_rd_cutoff()   -- inactive players drop off
  order by rating desc
  limit 100;

create or replace view leaderboard_weekly with (security_invoker = true) as
  select p.id as user_id, p.username, p.rating, p.rd, w.games, w.gain,
         coalesce(p.premium_until > now(), false) as supporter
  from profiles p
  join (select user_id, count(*) as games, sum(rating_after - rating_before) as gain
          from rating_history
         where created_at > now() - interval '7 days'
         group by user_id) w on w.user_id = p.id
  where p.username is not null and p.rating_updated_at is not null
    and effective_rd(p.rd, p.rating_updated_at) < leaderboard_rd_cutoff() and w.games >= 5
  order by w.gain desc
  limit 100;

revoke execute on function leaderboard_rd_cutoff() from public, anon, authenticated;
grant execute on function leaderboard_rd_cutoff() to anon, authenticated;
