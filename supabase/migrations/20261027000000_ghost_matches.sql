-- Phase 16: ghost matches (new_docs/SPEC_2.md § 12). supabase/schema.sql is the source of truth.
-- With no real opponent near your rating, ranked_enqueue reuses the scramble of a recently
-- resolved match and compares you against that solve ("the ghost"): instantly and unrated
-- after you submit, and rated, one-sided, if nobody claims your match within 24h.
-- Merged into the live functions (not replaced): ranked_enqueue gains the ghost step,
-- housekeeping resolves ghost matches before the existing bye / DNF-loss rules, and
-- my_matches gains three columns at the end.

alter table matches
  add column ghost_solve_id    uuid references solves(id) on delete set null,   -- account deletion
  add column ghost_rating      double precision,
  add column ghost_rd          double precision,
  add column resolved_vs_ghost boolean not null default false;
create index matches_ghost_solve on matches (ghost_solve_id) where ghost_solve_id is not null;
-- At most one live match per scramble (a ghost reuses a resolved match's scramble).
create unique index matches_live_scramble on matches (scramble) where status in ('open', 'both_claimed');

grant select (ghost_solve_id, ghost_rating, resolved_vs_ghost) on matches to authenticated;

-- Ghost: the ghost solve of my match, once I've finished mine (instant result + replay).
create policy solves_read_ghost on solves for select using (
  exists (select 1 from matches m
           where m.ghost_solve_id = solves.id and m.player_a = auth.uid()
             and exists (select 1 from participants p
                          where p.match_id = m.id and p.user_id = auth.uid() and p.finished_at is not null)));

-- Unclaimed for 24h with a ghost: rated, one-sided, against the ghost. Only the live player's
-- rating changes, using the ghost player's rating at the time of their solve. A DNF loses.
create or replace function resolve_vs_ghost(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m matches%rowtype; sa solves%rowtype; sg solves%rowtype; score double precision;
  ra double precision; rda double precision; va double precision; na record;
begin
  select * into m from matches where id = p_match for update;
  if not found or m.status <> 'open' or m.ghost_solve_id is null then return; end if;
  select * into sa from solves where match_id = p_match and user_id = m.player_a;
  select * into sg from solves where id = m.ghost_solve_id;
  if sa.id is null or sg.id is null then return; end if;
  score := case when sa.dnf then 0
                when abs(sa.time_ms - sg.time_ms) <= 10 then 0.5
                when sa.time_ms < sg.time_ms then 1 else 0 end;
  select rating, effective_rd(rd, rating_updated_at), volatility into ra, rda, va
    from profiles where id = m.player_a for update;
  select * into na from glicko2_update(ra, rda, va, m.ghost_rating, coalesce(m.ghost_rd, 50), score);
  update profiles set rating = na.r_new, rd = na.rd_new, volatility = na.sigma_new, rating_updated_at = now(),
    wins = wins + (score = 1)::int, losses = losses + (score = 0)::int, draws = draws + (score = 0.5)::int
   where id = m.player_a;
  insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after)
  values (m.player_a, p_match, (case score when 1 then 'win' when 0 then 'loss' else 'draw' end)::outcome_t,
          ra, na.r_new, na.rd_new);
  update matches set status = 'resolved', resolved_vs_ghost = true,
                     winner = case when score = 1 then m.player_a end, resolved_at = now()
   where id = p_match;
end $$;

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
     and not s.dnf and cardinality(s.flags) = 0
     and m.resolved_at > now() - interval '90 days'
     and abs(rh.rating_before - my_rating) <= 200
     and not exists (select 1 from solves x where x.user_id = me and x.scramble = m.scramble)
     and not exists (select 1 from matches lm where lm.scramble = m.scramble
                      and lm.status in ('open', 'both_claimed'))          -- one live match per scramble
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

create or replace function housekeeping() returns void
language plpgsql security definer set search_path = public as $$
declare p record; ab record; r double precision; rdx double precision; vol double precision; nr record;
begin
  -- 1. DNF anyone past their deadline (abandoned tab, refresh, never submitted).
  for p in select id from participants where finished_at is null and deadline_at < now() loop
    perform solve_submit(p.id, true, null, 0, 0, null, '[]'::jsonb, array['TIMEOUT']);
  end loop;

  -- 2. Creator never pressed Start within 10 min: they never saw a scramble, so cancel.
  --    (A creator who started and then DNF'd stays in the pool and can be claimed.)
  update matches m set status = 'cancelled', resolved_at = now()
   where m.status = 'open' and m.created_at < now() - interval '10 minutes'
     and not exists (select 1 from participants pa where pa.match_id = m.id and pa.user_id = m.player_a);

  -- 3. Claimer never pressed Start within 10 min: release the claim (they never saw the scramble).
  update matches m set player_b = null, rating_b = null, status = 'open', claimed_at = null
   where m.status = 'both_claimed' and m.claimed_at < now() - interval '10 minutes'
     and not exists (select 1 from participants pb where pb.match_id = m.id and pb.user_id = m.player_b);

  -- 4. Open matches nobody claimed in 24h. One with a ghost resolves rated, one-sided,
  --    against the ghost (a creator's DNF loses to it). Only ghost-less matches reach the
  --    bye rules below.
  for p in select id from matches where status = 'open' and ghost_solve_id is not null
                                  and created_at < now() - interval '24 hours' loop
    perform resolve_vs_ghost(p.id);
  end loop;
  --    Ghost-less: they become byes.
  --    A creator who DNF'd still loses rating, as a loss to a same-rated provisional opponent
  --    (RD 350), so abandoning a bad scramble is never free.
  for ab in select mt.id, mt.player_a from matches mt
            where mt.status = 'open' and mt.created_at < now() - interval '24 hours'
              and exists (select 1 from solves s where s.match_id = mt.id and s.user_id = mt.player_a and s.dnf)
            for update skip locked loop
    select rating, effective_rd(rd, rating_updated_at), volatility into r, rdx, vol
      from profiles where id = ab.player_a for update;
    select * into nr from glicko2_update(r, rdx, vol, r, 350, 0);
    update profiles set rating = nr.r_new, rd = nr.rd_new, volatility = nr.sigma_new,
                        rating_updated_at = now(), losses = losses + 1
     where id = ab.player_a;
    insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after)
    values (ab.player_a, ab.id, 'loss', r, nr.r_new, nr.rd_new);
  end loop;
  --    Otherwise no rating change, and the creator's solve counts as a solo solve.
  with b as (
    update matches set status = 'bye', resolved_at = now()
     where status = 'open' and created_at < now() - interval '24 hours'
    returning id)
  update solves s set mode = 'solo' from b where s.match_id = b.id and not s.dnf;

  -- 5. Expire idle rooms.
  update rooms set status = 'expired'
   where status <> 'expired' and last_activity_at < now() - interval '2 hours';
end $$;

create or replace view my_matches with (security_invoker = true) as
  select m.id, m.puzzle, m.status, m.player_a, m.player_b, m.rating_a, m.rating_b,
         m.winner, m.created_at, m.claimed_at, m.resolved_at,
         p.id          as my_participant_id,
         p.started_at  as my_started_at,
         p.finished_at as my_finished_at,
         m.ghost_solve_id, m.ghost_rating, m.resolved_vs_ghost
  from matches m
  left join participants p on p.match_id = m.id and p.user_id = auth.uid()
  where m.player_a = auth.uid() or m.player_b = auth.uid();

revoke execute on function resolve_vs_ghost(uuid) from public, anon, authenticated;
grant execute on function resolve_vs_ghost(uuid) to service_role;
