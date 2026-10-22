-- player_rank(): leaderboard place for any player, beyond the listed top 100.
-- supabase/schema.sql is the source of truth.
create or replace function player_rank(p_user uuid) returns int
language sql stable set search_path = public as $$
  select 1 + (select count(*)::int from profiles o
               where o.id <> me.id and o.username is not null
                 and effective_rd(o.rd, o.rating_updated_at) < 110 and o.rating > me.rating)
    from profiles me where me.id = p_user;
$$;

revoke execute on function player_rank(uuid) from public, anon, authenticated;
grant execute on function player_rank(uuid) to anon, authenticated;
