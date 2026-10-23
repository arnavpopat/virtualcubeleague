-- Stats overview percentiles. supabase/schema.sql is the source of truth.

-- /stats: where the caller stands among accounts (guests left out) on each summary stat, over
-- all their solves or one mode. Each stat: rank (1 + players strictly better) and of (players
-- with a value). Lower is better for best and mean, higher for solves and time solving. Null
-- when the caller has no solves there. Only these counts leave the database.
create or replace function stats_percentiles(p_mode text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with per as (
    select s.user_id,
           count(*) as solves,
           min(s.time_ms) filter (where not s.dnf) as best,
           avg(s.time_ms) filter (where not s.dnf) as mean,
           coalesce(sum(s.time_ms) filter (where not s.dnf), 0) as total
      from solves s join profiles p on p.id = s.user_id
     where not p.is_guest and (p_mode is null or s.mode = p_mode)
     group by s.user_id
  ), me as (select * from per where user_id = auth.uid())
  select jsonb_build_object(
    'solves', jsonb_build_object('rank', 1 + (select count(*) from per where per.solves > me.solves), 'of', (select count(*) from per)),
    'best', case when me.best is null then null else jsonb_build_object(
      'rank', 1 + (select count(*) from per where per.best < me.best), 'of', (select count(*) from per where per.best is not null)) end,
    'mean', case when me.mean is null then null else jsonb_build_object(
      'rank', 1 + (select count(*) from per where per.mean < me.mean), 'of', (select count(*) from per where per.mean is not null)) end,
    'total', jsonb_build_object('rank', 1 + (select count(*) from per where per.total > me.total), 'of', (select count(*) from per))
  ) from me;
$$;

revoke execute on function stats_percentiles(text) from public, anon, authenticated;
grant execute on function stats_percentiles(text) to authenticated;
