-- Admin review of flagged solves: approve (counts as clean) or remove (off the leaderboards
-- and best single, never a ghost). Rating changes stay.

-- An admin's verdict on a flagged solve (docs/SPEC.md § 4), written only by admin_review_solve.
-- approved: counts as clean (Fastest leaderboard, ghost pool). removed: off the leaderboards
-- and the player's best single, never a ghost. Match results and rating changes stay.
create table solve_reviews (
  solve_id    uuid primary key references solves(id) on delete cascade,
  verdict     text not null check (verdict in ('approved', 'removed')),
  reviewed_by uuid references profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table solve_reviews enable row level security;
revoke all on solve_reviews from anon, authenticated;

-- Admin verdict on a solve: 'approved', 'removed', or null to clear it. Recomputes the
-- player's best single the way solve_submit builds it (non-challenge match/room/daily solves),
-- skipping removed ones. Called ONLY by the admin route, after its is_admin check.
create or replace function admin_review_solve(p_solve uuid, p_verdict text, p_admin uuid)
returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if p_verdict is not null and p_verdict not in ('approved', 'removed') then
    raise exception 'verdict must be approved, removed or null';
  end if;
  select user_id into u from solves where id = p_solve;
  if u is null then raise exception 'no such solve'; end if;
  if p_verdict is null then
    delete from solve_reviews where solve_id = p_solve;
  else
    insert into solve_reviews (solve_id, verdict, reviewed_by) values (p_solve, p_verdict, p_admin)
    on conflict (solve_id) do update set verdict = excluded.verdict, reviewed_by = excluded.reviewed_by, created_at = now();
  end if;
  update profiles set best_single_ms = (
    select min(s.time_ms) from solves s
     where s.user_id = u and s.participant_id is not null and s.challenge_id is null
       and not s.dnf and s.time_ms is not null
       and not exists (select 1 from solve_reviews r where r.solve_id = s.id and r.verdict = 'removed'))
   where id = u;
end $$;
revoke execute on function admin_review_solve(uuid, text, uuid) from public, anon, authenticated;
grant execute on function admin_review_solve(uuid, text, uuid) to service_role;

create or replace view leaderboard_fastest as
  select p.id as user_id, p.username, b.best_ms, b.solves,
         coalesce(p.premium_until > now(), false) as supporter
  from profiles p
  join (select user_id, min(time_ms) as best_ms, count(*) as solves
          from solves
         where mode = 'ranked' and not dnf and time_ms is not null
           and coalesce((select r.verdict = 'approved' from solve_reviews r where r.solve_id = solves.id),
                        cardinality(flags) = 0)
         group by user_id) b on b.user_id = p.id
  where p.username is not null
  order by b.best_ms, p.username
  limit 100;

create or replace function ranked_enqueue(p_puzzle puzzle_t default '333')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  my_rating double precision;
  last_opp uuid;
  m_id uuid;
  s_id bigint; s_text text;
  g_solve uuid; g_scr text; g_rating double precision; g_rd double precision;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'guests cannot play ranked';
  end if;
  perform pg_advisory_xact_lock(hashtext('enqueue:' || me::text));   -- no double-click races

  -- Idempotent: return a match I'm in but haven't finished.
  select m.id into m_id from matches m
   where m.status in ('open', 'both_claimed') and (m.player_a = me or m.player_b = me)
     and not exists (select 1 from participants p
                      where p.match_id = m.id and p.user_id = me and p.finished_at is not null)
   order by m.created_at limit 1;
  if m_id is not null then return m_id; end if;

  select rating into my_rating from profiles where id = me;
  select case when m.player_a = me then m.player_b else m.player_a end into last_opp
    from matches m where (m.player_a = me or m.player_b = me) and m.status = 'resolved'
                     and not m.resolved_vs_ghost
   order by m.resolved_at desc limit 1;

  -- Claim an open match whose creator has pressed Start. The creator may be mid-solve,
  -- finished, or DNF (abandoned); the claimer can't tell and sees the result afterwards.
  -- Abandoning therefore costs rating, like in online chess.
  select m.id into m_id from matches m
   where m.puzzle = p_puzzle and m.status = 'open' and m.player_a <> me
     and (last_opp is null or m.player_a <> last_opp)
     and exists (select 1 from participants p where p.match_id = m.id and p.user_id = m.player_a)
     and abs(m.rating_a - my_rating) <=
         least(600, 100 + 50 * floor(extract(epoch from (now() - m.created_at)) / 600))
     and not exists (select 1 from solves sv where sv.user_id = me and sv.scramble = m.scramble)
   order by abs(m.rating_a - my_rating), m.created_at
   limit 1
   for update of m skip locked;

  if m_id is not null then
    update matches set player_b = me, rating_b = my_rating, status = 'both_claimed', claimed_at = now()
     where id = m_id;
    return m_id;
  end if;

  -- No real opponent: a ghost (new_docs/SPEC_2.md § 12). Reuse the scramble of a recently
  -- resolved match with a clean, rated solve by someone near my rating. I see an instant,
  -- unrated comparison after submitting; the match stays open for a real claimer, and if
  -- nobody claims it in 24h it resolves rated, one-sided, against the ghost (housekeeping).
  select s.id, m.scramble, rh.rating_before, rh.rd_after into g_solve, g_scr, g_rating, g_rd
    from solves s
    join matches m on m.id = s.match_id and m.status = 'resolved' and m.puzzle = p_puzzle
    join rating_history rh on rh.match_id = m.id and rh.user_id = s.user_id
   where s.user_id <> me and s.user_id <> '00000000-0000-0000-0000-000000000000'  -- deleted player
     and (last_opp is null or s.user_id <> last_opp)
     and not s.dnf
     and coalesce((select r.verdict = 'approved' from solve_reviews r where r.solve_id = s.id),
                  cardinality(s.flags) = 0)                         -- clean, or approved by an admin
     and m.resolved_at > now() - interval '90 days'
     and abs(rh.rating_before - my_rating) <= 200
     and not exists (select 1 from solves x where x.user_id = me and x.scramble = m.scramble)
     and not exists (select 1 from matches lm where lm.scramble = m.scramble
                      and lm.status in ('open', 'both_claimed'))          -- one live match per scramble
     and not exists (select 1 from challenges ch where ch.scramble = m.scramble)  -- public through a challenge link
   order by abs(rh.rating_before - my_rating), m.resolved_at desc
   limit 1;
  if g_solve is not null then
    begin
      insert into matches (puzzle, scramble, player_a, rating_a, ghost_solve_id, ghost_rating, ghost_rd)
      values (p_puzzle, g_scr, me, my_rating, g_solve, g_rating, g_rd)
      returning id into m_id;
      return m_id;
    exception when unique_violation then
      null;  -- someone took this scramble a moment ago (matches_live_scramble): use the pool
    end;
  end if;

  -- Otherwise create a new match from the pool.
  select id, scramble into s_id, s_text from scrambles
   where puzzle = p_puzzle and not used order by id limit 1 for update skip locked;
  if s_id is null then raise exception 'scramble pool empty'; end if;
  update scrambles set used = true where id = s_id;

  insert into matches (puzzle, scramble, player_a, rating_a) values (p_puzzle, s_text, me, my_rating)
  returning id into m_id;
  return m_id;
end $$;
