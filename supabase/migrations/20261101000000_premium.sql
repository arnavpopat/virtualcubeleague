-- Phase 10: premium (new_docs/SPEC_2.md § 1, § 4). supabase/schema.sql is the source of truth.
-- Gating is server-side: has_premium() in RLS. Nothing that affects competition is ever
-- premium. premium_until is public (Supporter badge) and set only by billing_sync(), which the
-- Stripe webhook calls with the service role.

alter table profiles add column premium_until timestamptz;

-- Stripe identifiers and subscription state. Service role only.
create table billing (
  user_id                uuid primary key references profiles(id) on delete cascade,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  status                 text,               -- Stripe subscription status
  current_period_end     timestamptz,
  updated_at             timestamptz not null default now()
);

-- CFOP analysis of a solve (src/engine/analysis.ts), computed by the server for every solve,
-- free or premium, so upgrading unlocks the whole history. Readable only with premium.
create table solve_analysis (
  solve_id    uuid primary key references solves(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  method      text not null check (method in ('cfop', 'other')),
  cross_face  smallint check (cross_face between 0 and 5),
  stages      jsonb not null default '[]'::jsonb,              -- StageSplit[]
  cross_ms    int, f2l_ms int, oll_ms int, pll_ms int,         -- stage durations, for aggregates
  oll_case    text,
  pll_case    text,
  created_at  timestamptz not null default now()
);
create index solve_analysis_user on solve_analysis (user_id, created_at desc);

alter table billing        enable row level security;
alter table solve_analysis enable row level security;
revoke all on billing, solve_analysis from anon, authenticated;

create or replace function has_premium(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select premium_until > now() from profiles where id = p_user), false);
$$;
grant select on solve_analysis to authenticated;
create policy solve_analysis_read_premium on solve_analysis for select using (
  has_premium(auth.uid()) and exists (select 1 from solves s where s.id = solve_analysis.solve_id));

-- Stripe webhook (service role): store the subscription as Stripe reports it now, and set
-- premium until the paid period ends plus 3 days' grace while it's active (or retrying a
-- payment). Any other status (canceled, unpaid, incomplete) ends premium now. Returns the new
-- premium_until.
create or replace function billing_sync(p_user uuid, p_customer text, p_subscription text,
  p_status text, p_period_end timestamptz) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  insert into billing (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, updated_at)
  values (p_user, p_customer, p_subscription, p_status, p_period_end, now())
  on conflict (user_id) do update set
    stripe_customer_id     = coalesce(excluded.stripe_customer_id, billing.stripe_customer_id),
    stripe_subscription_id = excluded.stripe_subscription_id,
    status                 = excluded.status,
    current_period_end     = excluded.current_period_end,
    updated_at             = now();
  select case when p_status in ('active', 'trialing', 'past_due') and p_period_end is not null
              then p_period_end + interval '3 days'
              else least(coalesce(p.premium_until, now()), now()) end
    into until from profiles p where p.id = p_user;
  update profiles set premium_until = until where id = p_user;
  return until;
end $$;

-- Backfill (service role): finished solves with a move log and no analysis yet, oldest first.
-- POST /api/admin/analysis/backfill analyzes them in batches.
create or replace function analysis_backlog(p_limit int)
returns table (id uuid, user_id uuid, scramble text, moves jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.user_id, s.scramble, s.moves from solves s
   where not s.dnf and jsonb_array_length(s.moves) > 0
     and not exists (select 1 from solve_analysis a where a.solve_id = s.id)
   order by s.created_at, s.id
   limit p_limit;
$$;

-- Free teaser: how many of your solves are analyzed, and whether you have premium. Counts
-- only, never analysis values.
create or replace function analysis_teaser()
returns table (analyzed_solves bigint, premium boolean)
language sql stable security definer set search_path = public as $$
  select (select count(*) from solve_analysis where user_id = auth.uid()), has_premium(auth.uid());
$$;

-- Leaderboards show the Supporter badge.
create or replace view leaderboard_all_time with (security_invoker = true) as
  select id as user_id, username, rating, rd, wins, losses, draws, best_single_ms,
         coalesce(premium_until > now(), false) as supporter
  from profiles
  where username is not null and effective_rd(rd, rating_updated_at) < 110   -- inactive players drop off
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
  where p.username is not null and effective_rd(p.rd, p.rating_updated_at) < 110 and w.games >= 5
  order by w.gain desc
  limit 100;

create or replace view leaderboard_fastest as
  select p.id as user_id, p.username, b.best_ms, b.solves,
         coalesce(p.premium_until > now(), false) as supporter
  from profiles p
  join (select user_id, min(time_ms) as best_ms, count(*) as solves
          from solves
         where mode = 'ranked' and not dnf and time_ms is not null and cardinality(flags) = 0
         group by user_id) b on b.user_id = p.id
  where p.username is not null
  order by b.best_ms, p.username
  limit 100;

-- Account deletion: analysis follows the ranked solves kept for opponents (the placeholder).
create or replace function delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare placeholder constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if p_user = placeholder then raise exception 'cannot delete the placeholder'; end if;
  update matches set status = 'cancelled', resolved_at = now()
   where status in ('open', 'both_claimed') and (player_a = p_user or player_b = p_user);
  update solves set user_id = placeholder, participant_id = null
   where user_id = p_user and (
     match_id in (select id from matches where status = 'resolved')
     or room_round_id in (select id from room_rounds where resolved_at is not null));
  update matches set player_a = placeholder where player_a = p_user;
  update matches set player_b = placeholder where player_b = p_user;
  update matches set winner = placeholder where winner = p_user;
  update room_rounds set winner = placeholder where winner = p_user;
  update solve_analysis a set user_id = placeholder   -- analysis follows the solves kept above
    from solves s where s.id = a.solve_id and s.user_id = placeholder and a.user_id = p_user;
  delete from solves where user_id = p_user;          -- solo history, unfinished solves
  delete from participants where user_id = p_user;
  delete from rating_history where user_id = p_user;
  delete from rooms where host = p_user;              -- cascades their rooms' rounds
  delete from room_players where user_id = p_user;
  delete from profiles where id = p_user;
  delete from auth.users where id = p_user;           -- the login itself (identities, sessions cascade)
end $$;

revoke execute on function has_premium(uuid), analysis_teaser(),
  billing_sync(uuid, text, text, text, timestamptz), analysis_backlog(int) from public, anon, authenticated;
grant execute on function has_premium(uuid) to anon, authenticated;
grant execute on function analysis_teaser() to authenticated;
grant execute on function billing_sync(uuid, text, text, text, timestamptz), analysis_backlog(int) to service_role;
