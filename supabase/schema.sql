-- VirtualCubeLeague schema. Single source of truth.
-- Copy into supabase/migrations/0001_init.sql and apply with `supabase db reset`.
--
-- Security model (see docs/ARCHITECTURE.md § 4):
--   * RLS is enabled on every table.
--   * Supabase grants anon/authenticated ALL on public tables by default, so we
--     REVOKE table-wide access and GRANT back only safe columns. Column-level
--     REVOKE alone does nothing while a table-wide grant exists.
--   * Clients never write tables directly. Writes go through security definer
--     functions (client RPCs) or service-role-only functions called from
--     Next.js route handlers.
--   * Postgres grants EXECUTE on functions to PUBLIC by default; every function
--     below has explicit revoke/grant lines.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ===========================================================================
-- Enums
-- ===========================================================================
create type puzzle_t     as enum ('333');
create type match_status as enum ('open', 'both_claimed', 'resolved', 'bye', 'cancelled');
create type room_status  as enum ('lobby', 'racing', 'finished', 'expired');
create type room_format  as enum ('single', 'bo3', 'ao5');
create type outcome_t    as enum ('win', 'loss', 'draw');
create type daily_kind   as enum ('scramble', 'comp');   -- scramble: 1 solve, anyone; comp: Ao5, accounts

-- ===========================================================================
-- Tables (all tables first, then policies, so references always resolve)
-- ===========================================================================
create table profiles (
  id                uuid primary key,                       -- = auth.users.id (kept in step by triggers; see Account deletion)
  username          text check (username ~ '^[A-Za-z0-9_]{3,20}$'),  -- null for guests / unclaimed
  is_guest          boolean not null default false,
  rating            double precision not null default 1500,
  rd                double precision not null default 350,
  volatility        double precision not null default 0.06,
  rating_updated_at timestamptz,
  wins              int not null default 0,
  losses            int not null default 0,
  draws             int not null default 0,
  best_single_ms    int,
  keymap            jsonb,                                  -- null = cstimer default; { "<event.code>": "<move>" }
  settings          jsonb not null default '{}'::jsonb,     -- colors, animation speed
  is_admin          boolean not null default false,
  premium_until     timestamptz,                            -- premium while > now(); public (Supporter badge), set only by billing_sync()
  created_at        timestamptz not null default now()
);
create unique index profiles_username_lower on profiles (lower(username));

-- Scramble pool. Server-filled; never readable by clients.
create table scrambles (
  id         bigserial primary key,
  puzzle     puzzle_t not null default '333',
  scramble   text not null,
  used       boolean not null default false,
  created_at timestamptz not null default now()
);
create index scrambles_unused on scrambles (puzzle, id) where not used;

-- Async ranked matches
create table matches (
  id          uuid primary key default gen_random_uuid(),
  puzzle      puzzle_t not null default '333',
  scramble    text not null,                               -- never client-readable; revealed via match_start()
  status      match_status not null default 'open',
  player_a    uuid not null references profiles(id),       -- creator
  player_b    uuid references profiles(id),                -- claimer
  rating_a    double precision not null,
  rating_b    double precision,
  winner      uuid references profiles(id),                -- null on draw / bye / cancel
  created_at  timestamptz not null default now(),
  claimed_at  timestamptz,
  resolved_at timestamptz
);
create index matches_open     on matches (puzzle, created_at) where status = 'open';
create index matches_player_a on matches (player_a);
create index matches_player_b on matches (player_b);

-- Live private rooms
create table rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text unique not null,
  host             uuid not null references profiles(id),
  format           room_format not null default 'single',
  puzzle           puzzle_t not null default '333',
  status           room_status not null default 'lobby',
  max_players      int not null default 2,
  rematch_code     text,                                    -- set once by room_rematch()
  created_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);

create table room_players (
  room_id   uuid not null references rooms(id) on delete cascade,
  user_id   uuid not null references profiles(id),
  ready     boolean not null default false,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),         -- heartbeat; see room_heartbeat()
  primary key (room_id, user_id)
);
create index room_players_user on room_players (user_id);

create table room_rounds (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references rooms(id) on delete cascade,
  round_no    int not null,
  scramble    text not null,                               -- never client-readable; via room_round_scramble() once starts_at passes
  starts_at   timestamptz not null,                        -- inspection starts for everyone at this instant
  winner      uuid references profiles(id),
  resolved_at timestamptz,
  unique (room_id, round_no)
);

-- Daily Scramble / Daily Comp (new_docs/SPEC_2.md § 9-10): one event per kind per Pacific day,
-- created ahead of time by housekeeping. Scrambles are never client-readable.
create table daily_events (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,                              -- Pacific day (daily_zone())
  kind       daily_kind not null,
  number     int not null,                               -- "VCL Daily Scramble #142"
  puzzle     puzzle_t not null default '333',
  scrambles  text[] not null check (cardinality(scrambles) in (1, 5)),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  unique (day, kind),
  unique (kind, number)
);

-- Results an admin removed from a daily leaderboard (suspected leak / cheating). The solves stay.
create table daily_removals (
  event_id   uuid not null references daily_events(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  removed_by uuid references profiles(id) on delete set null,
  reason     text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- One row per player per ranked match, live round or daily attempt. Creating it = scramble revealed
-- = commitment.
create table participants (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid references matches(id) on delete cascade,
  room_round_id uuid references room_rounds(id) on delete cascade,
  daily_event_id uuid references daily_events(id) on delete cascade,
  attempt_idx   smallint check (attempt_idx between 0 and 4),
  user_id       uuid not null references profiles(id),
  started_at    timestamptz not null default now(),
  deadline_at   timestamptz not null default now() + interval '10 minutes',
  finished_at   timestamptz
  -- participants_context_check: added with challenge_id, after the challenges table
);
create unique index participants_match_user on participants (match_id, user_id)      where match_id is not null;
create unique index participants_round_user on participants (room_round_id, user_id) where room_round_id is not null;
create index participants_pending on participants (deadline_at) where finished_at is null;

create table solves (
  id             uuid primary key default gen_random_uuid(),
  participant_id uuid unique references participants(id) on delete cascade,  -- null for solo
  match_id       uuid references matches(id) on delete cascade,              -- denormalized for RLS
  room_round_id  uuid references room_rounds(id) on delete cascade,          -- denormalized for RLS
  daily_event_id uuid references daily_events(id) on delete cascade,         -- denormalized for RLS
  attempt_idx    smallint,                                                   -- daily: 0-4
  user_id        uuid not null references profiles(id),
  puzzle         puzzle_t not null default '333',
  scramble       text not null,
  dnf            boolean not null default false,
  time_ms        int,                                    -- null when dnf
  qtm            int not null default 0,
  htm            int not null default 0,
  tps            double precision,
  inspection_ms  int,
  moves          jsonb not null default '[]'::jsonb,     -- MoveLog
  flags          text[] not null default '{}',           -- anti-cheat; admin/service role only
  mode           text not null constraint solves_mode_check check (mode in ('solo', 'ranked', 'live', 'daily', 'challenge')),
  created_at     timestamptz not null default now()
);
create index solves_user     on solves (user_id, created_at desc);
create index solves_match    on solves (match_id) where match_id is not null;
create index solves_round    on solves (room_round_id) where room_round_id is not null;
create index solves_scramble on solves (user_id, scramble);
create index solves_flagged  on solves (created_at desc) where cardinality(flags) > 0;

-- An admin's verdict on a flagged solve (docs/SPEC.md § 4), written only by admin_review_solve.
-- approved: counts as clean (Fastest leaderboard, ghost pool). removed: off the leaderboards
-- and the player's best single, never a ghost. Match results and rating changes stay.
create table solve_reviews (
  solve_id    uuid primary key references solves(id) on delete cascade,
  verdict     text not null check (verdict in ('approved', 'removed')),
  reviewed_by uuid references profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index participants_daily_user on participants (daily_event_id, user_id, attempt_idx)
  where daily_event_id is not null;
create index solves_daily on solves (daily_event_id) where daily_event_id is not null;

-- Challenge links (new_docs/SPEC_2.md § 11.2): "beat my time on this scramble". Unrated. The
-- scramble is never client-readable; challenge_info / challenge_results are the public view.
create table challenges (
  id              uuid primary key default gen_random_uuid(),
  code            text unique not null,
  creator         uuid not null references profiles(id) on delete cascade,
  source_solve_id uuid not null references solves(id) on delete cascade,
  puzzle          puzzle_t not null default '333',
  scramble        text not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '30 days'
);
create index challenges_scramble on challenges (scramble);
create index challenges_creator on challenges (creator, created_at desc);
create index challenges_source on challenges (source_solve_id);   -- RLS + cascade
alter table participants
  add column challenge_id uuid references challenges(id) on delete cascade,
  add constraint participants_context_check
    check (num_nonnulls(match_id, room_round_id, daily_event_id, challenge_id) = 1
         and ((daily_event_id is null) = (attempt_idx is null)));
alter table solves add column challenge_id uuid references challenges(id) on delete cascade;
create unique index participants_challenge_user on participants (challenge_id, user_id) where challenge_id is not null;
create index solves_challenge on solves (challenge_id) where challenge_id is not null;

-- Ghost matches (new_docs/SPEC_2.md § 12): the solve a lone player is compared against, and
-- its player's rating at the time. Added after solves, which it references.
alter table matches
  add column ghost_solve_id    uuid references solves(id) on delete set null,   -- account deletion
  add column ghost_rating      double precision,
  add column ghost_rd          double precision,
  add column resolved_vs_ghost boolean not null default false;
create index matches_ghost_solve on matches (ghost_solve_id) where ghost_solve_id is not null;
-- At most one live match per scramble (a ghost reuses a resolved match's scramble).
create unique index matches_live_scramble on matches (scramble) where status in ('open', 'both_claimed');

create table rating_history (
  id            bigserial primary key,
  user_id       uuid not null references profiles(id),
  match_id      uuid references matches(id),
  outcome       outcome_t,
  rating_before double precision not null,
  rating_after  double precision not null,
  rd_after      double precision not null,
  created_at    timestamptz not null default now()
);
create index rating_history_user on rating_history (user_id, created_at desc);
create index rating_history_recent on rating_history (created_at);

-- Trainer (new_docs/SPEC_2.md § 3): non-competitive, so players write their own rows directly.
create table trainer_attempts (
  id         bigserial primary key,
  user_id    uuid not null references profiles(id) on delete cascade,
  case_set   text not null check (case_set in ('cross', 'f2l', 'oll', 'pll')),
  case_id    text not null check (char_length(case_id) <= 40),
  time_ms    int  not null check (time_ms between 0 and 600000),
  moves      int  not null check (moves between 0 and 1000),
  optimal    int,                                   -- cross trainer: optimal length
  success    boolean not null default true,
  created_at timestamptz not null default now()
);
create index trainer_attempts_case on trainer_attempts (user_id, case_set, case_id, created_at desc);

-- Learning status per case (client-written) and a custom algorithm (server-written, after
-- POST /api/trainer/alg checks that it solves the case).
create table trainer_case_prefs (
  user_id    uuid not null references profiles(id) on delete cascade,
  case_set   text not null check (case_set in ('f2l', 'oll', 'pll')),
  case_id    text not null check (char_length(case_id) <= 40),
  alg        text check (char_length(alg) <= 200),
  status     text not null default 'learning' check (status in ('not_started', 'learning', 'learned')),
  updated_at timestamptz not null default now(),
  primary key (user_id, case_set, case_id)
);

-- Premium (new_docs/SPEC_2.md § 1, § 4.1). Gating is server-side: has_premium() in RLS. Nothing
-- that affects competition is ever premium.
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

-- ===========================================================================
-- Profile lifecycle triggers
-- ===========================================================================
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare wanted text := nullif(trim(new.raw_user_meta_data->>'username'), '');
begin
  -- Registration passes the chosen username in user metadata. If it's invalid or
  -- was taken in the meantime, create the profile without one: /onboarding asks.
  begin
    insert into profiles (id, is_guest, username) values (new.id, coalesce(new.is_anonymous, false), wanted);
  exception when unique_violation or check_violation then
    insert into profiles (id, is_guest) values (new.id, coalesce(new.is_anonymous, false));
  end;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Client RPC: does the signed-in account have a password? (Google sign-ups don't,
-- until they set one.) Reads auth.users, which clients can't; answers only for
-- the caller.
create or replace function has_password() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = auth.uid();
$$;

-- Client RPC (anon too): is this username free and valid? For the register form.
-- Usernames are public already (profiles is world-readable), so this leaks nothing.
create or replace function username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_username ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from profiles where lower(username) = lower(p_username));
$$;

-- Guest upgraded to a full account
create or replace function handle_user_upgraded() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update profiles set is_guest = coalesce(new.is_anonymous, false) where id = new.id;
  return new;
end $$;
create trigger on_auth_user_upgraded after update of is_anonymous on auth.users
  for each row execute function handle_user_upgraded();

-- ===========================================================================
-- RLS helper (security definer avoids recursive policies on room_players)
-- ===========================================================================
create or replace function is_room_member(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from room_players where room_id = p_room and user_id = auth.uid());
$$;

-- WCA average of 5: drop best and worst, mean of the middle 3. NULL entries are DNFs;
-- 2+ DNFs -> NULL (a DNF average).
create or replace function wca_ao5(times int[]) returns int
language sql immutable as $$
  select case
    when cardinality(times) <> 5 then null
    when (select count(*) from unnest(times) t where t is null) >= 2 then null
    else (select round(avg(t))::int
            from (select t from unnest(times) t order by t nulls last offset 1 limit 3) mid)
  end;
$$;

-- Take n unused scrambles from the pool (null if there aren't enough).
create or replace function take_scrambles(p_puzzle puzzle_t, n int) returns text[]
language plpgsql security definer set search_path = public as $$
declare arr text[];
begin
  if (select count(*) from scrambles where puzzle = p_puzzle and not used) < n then return null; end if;
  with picked as (
    select id from scrambles where puzzle = p_puzzle and not used
     order by id limit n for update skip locked
  ), upd as (
    update scrambles s set used = true from picked where s.id = picked.id returning s.id, s.scramble
  )
  select array_agg(scramble order by id) into arr from upd;
  return arr;
end $$;

-- Has the caller finished every attempt of this daily event? (Used in RLS.)
create or replace function daily_done(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select count(*) from participants
                    where daily_event_id = p_event and user_id = auth.uid() and finished_at is not null)
                  >= (select cardinality(scrambles) from daily_events where id = p_event), false);
$$;

-- Is the caller the creator of, or a finisher in, this challenge? (Used in RLS.)
create or replace function can_see_challenge(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges where id = p_challenge and creator = auth.uid())
      or exists (select 1 from participants where challenge_id = p_challenge
                  and user_id = auth.uid() and finished_at is not null);
$$;

-- Is this solve the source of a challenge the caller can see? (Used in RLS.)
create or replace function challenge_source_visible(p_solve uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from challenges c where c.source_solve_id = p_solve and can_see_challenge(c.id));
$$;

-- ===========================================================================
-- RLS + grants
-- ===========================================================================
alter table profiles       enable row level security;
alter table scrambles      enable row level security;
alter table matches        enable row level security;
alter table rooms          enable row level security;
alter table room_players   enable row level security;
alter table room_rounds    enable row level security;
alter table participants   enable row level security;
alter table solves         enable row level security;
alter table rating_history enable row level security;
alter table daily_events   enable row level security;
alter table daily_removals enable row level security;
alter table challenges     enable row level security;
alter table trainer_attempts   enable row level security;
alter table trainer_case_prefs enable row level security;
alter table billing            enable row level security;
alter table solve_analysis     enable row level security;
alter table solve_reviews      enable row level security;

revoke all on profiles, scrambles, matches, rooms, room_players, room_rounds,
              participants, solves, rating_history, daily_events, daily_removals, challenges,
              trainer_attempts, trainer_case_prefs, billing, solve_analysis, solve_reviews
              from anon, authenticated;
revoke all on sequence scrambles_id_seq, rating_history_id_seq, trainer_attempts_id_seq from anon, authenticated;

-- profiles: public read; owner may update only these columns
grant select on profiles to anon, authenticated;
grant update (username, keymap, settings) on profiles to authenticated;
create policy profiles_read on profiles for select using (true);
create policy profiles_update_own on profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

-- scrambles: no grants, no policies

-- matches: own matches, every column except scramble
grant select (id, puzzle, status, player_a, player_b, rating_a, rating_b, winner,
              created_at, claimed_at, resolved_at,
              ghost_solve_id, ghost_rating, resolved_vs_ghost) on matches to authenticated;
create policy matches_read_own on matches for select
  using (player_a = auth.uid() or player_b = auth.uid());

-- rooms / players / rounds: members only
grant select on rooms, room_players to authenticated;
grant select (id, room_id, round_no, starts_at, winner, resolved_at) on room_rounds to authenticated;
create policy rooms_read_members        on rooms        for select using (is_room_member(id));
create policy room_players_read_members on room_players for select using (is_room_member(room_id));
create policy room_rounds_read_members  on room_rounds  for select
  using (is_room_member(room_id) and starts_at <= now());

-- participants: own rows
grant select on participants to authenticated;
create policy participants_read_own on participants for select using (user_id = auth.uid());

-- solves: every column except flags. Own solves always; opponents' once resolved (replays).
grant select (id, participant_id, match_id, room_round_id, user_id, puzzle, scramble, dnf,
              time_ms, qtm, htm, tps, inspection_ms, moves, mode, created_at,
              daily_event_id, attempt_idx, challenge_id) on solves to authenticated;
create policy solves_read_own on solves for select using (user_id = auth.uid());
create policy solves_read_resolved_match on solves for select using (
  match_id is not null and exists (
    select 1 from matches m where m.id = solves.match_id and m.status = 'resolved'))  -- matches RLS limits to own matches
;
create policy solves_read_resolved_round on solves for select using (
  room_round_id is not null and exists (
    select 1 from room_rounds rr where rr.id = solves.room_round_id and rr.resolved_at is not null))  -- room_rounds RLS limits to members
;
-- Daily: others' solves once you've finished all your attempts, or once the day is over.
create policy solves_read_daily on solves for select using (
  daily_event_id is not null and (
    daily_done(daily_event_id)
    or exists (select 1 from daily_events e where e.id = solves.daily_event_id and e.ends_at <= now())));
-- Challenge: its attempts and its source solve, for the creator and for anyone who finished it.
create policy solves_read_challenge on solves for select using (
  (challenge_id is not null and can_see_challenge(challenge_id))
  or challenge_source_visible(id));
-- Ghost: the ghost solve of my match, once I've finished mine (instant result + replay).
create policy solves_read_ghost on solves for select using (
  exists (select 1 from matches m
           where m.ghost_solve_id = solves.id and m.player_a = auth.uid()
             and exists (select 1 from participants p
                          where p.match_id = m.id and p.user_id = auth.uid() and p.finished_at is not null)));

-- daily events: public metadata, never the scrambles; removals: server only
grant select (id, day, kind, number, puzzle, starts_at, ends_at) on daily_events to anon, authenticated;
create policy daily_events_read on daily_events for select using (true);

-- trainer: own rows only; the custom alg is server-written, so clients get status-only writes
grant select, insert, delete on trainer_attempts to authenticated;
grant usage on sequence trainer_attempts_id_seq to authenticated;
create policy trainer_attempts_own_read   on trainer_attempts for select using (user_id = auth.uid());
create policy trainer_attempts_own_insert on trainer_attempts for insert with check (user_id = auth.uid());
create policy trainer_attempts_own_delete on trainer_attempts for delete using (user_id = auth.uid());
grant select, delete on trainer_case_prefs to authenticated;
grant insert (case_set, case_id, status, user_id), update (status, updated_at) on trainer_case_prefs to authenticated;
create policy trainer_prefs_own_read   on trainer_case_prefs for select using (user_id = auth.uid());
create policy trainer_prefs_own_insert on trainer_case_prefs for insert with check (user_id = auth.uid());
create policy trainer_prefs_own_update on trainer_case_prefs for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy trainer_prefs_own_delete on trainer_case_prefs for delete using (user_id = auth.uid());

-- billing: no grants, no policies (server only)

-- solve analysis: premium only, and only where the solve itself is visible (own, or a resolved
-- opponent's). The subquery runs under solves' RLS, so it inherits those rules.
create or replace function has_premium(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select premium_until > now() from profiles where id = p_user), false);
$$;
grant select on solve_analysis to authenticated;
create policy solve_analysis_read_premium on solve_analysis for select using (
  has_premium(auth.uid()) and exists (select 1 from solves s where s.id = solve_analysis.solve_id));

-- rating history: public
grant select on rating_history to anon, authenticated;
create policy rating_history_read on rating_history for select using (true);

-- RD grows with inactivity (c = 34.6 per day). Uses now(), so STABLE, not immutable.
create or replace function effective_rd(rd double precision, updated_at timestamptz) returns double precision
language sql stable as $$
  select case when updated_at is null then rd
    else least(350, sqrt(rd*rd + 34.6*34.6 * extract(epoch from (now() - updated_at)) / 86400.0)) end;
$$;

-- Who the Rating and This week boards list (and player_rank counts): players with at least
-- one rated match whose effective RD is below this. effective_rd never exceeds 350, so 351
-- lists everyone who has played ranked; 110 lists established players only (docs/RATING.md).
-- To change it, edit this and add a migration that replaces just this function.
create or replace function leaderboard_rd_cutoff() returns double precision
language sql immutable as $$ select 351::double precision $$;

-- Rating-leaderboard place for anyone, not just the listed top 100: 1 + the players the
-- Rating leaderboard lists who are rated above them. For anyone it doesn't list, it's
-- where they'd place. Null for an unknown id. Reads only public columns.
create or replace function player_rank(p_user uuid) returns int
language sql stable set search_path = public as $$
  select 1 + (select count(*)::int from profiles o
               where o.id <> me.id and o.username is not null
                 and o.rating_updated_at is not null
                 and effective_rd(o.rd, o.rating_updated_at) < leaderboard_rd_cutoff() and o.rating > me.rating)
    from profiles me where me.id = p_user;
$$;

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

-- ===========================================================================
-- Views
-- ===========================================================================
create view my_matches with (security_invoker = true) as
  select m.id, m.puzzle, m.status, m.player_a, m.player_b, m.rating_a, m.rating_b,
         m.winner, m.created_at, m.claimed_at, m.resolved_at,
         p.id          as my_participant_id,
         p.started_at  as my_started_at,
         p.finished_at as my_finished_at,
         m.ghost_solve_id, m.ghost_rating, m.resolved_vs_ghost
  from matches m
  left join participants p on p.match_id = m.id and p.user_id = auth.uid()
  where m.player_a = auth.uid() or m.player_b = auth.uid();

create view leaderboard_all_time with (security_invoker = true) as
  select id as user_id, username, rating, rd, wins, losses, draws, best_single_ms,
         coalesce(premium_until > now(), false) as supporter
  from profiles
  where username is not null and rating_updated_at is not null
    and effective_rd(rd, rating_updated_at) < leaderboard_rd_cutoff()   -- inactive players drop off
  order by rating desc
  limit 100;

-- Weekly = biggest rating gain over the last 7 days, minimum 5 ranked matches.
create view leaderboard_weekly with (security_invoker = true) as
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

-- Trainer: per-case aggregates of the caller's own attempts (RLS on trainer_attempts).
create view trainer_case_stats with (security_invoker = true) as
  select user_id, case_set, case_id,
         count(*)                                   as attempts,
         min(time_ms) filter (where success)        as best_ms,
         avg(time_ms) filter (where success)        as mean_ms,
         avg(case when success then 0 else 1 end)   as fail_rate,
         max(created_at)                            as last_at
  from trainer_attempts
  group by user_id, case_set, case_id;

-- Fastest = best single from ranked solves that verified and carry no anti-cheat flags,
-- unless an admin approved them; an admin-removed solve never counts.
-- Deliberately NOT security_invoker: it must read solves.flags (hidden from clients) to
-- exclude flagged solves. It exposes only username, best time and solve count.
create view leaderboard_fastest as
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

revoke all on my_matches, leaderboard_all_time, leaderboard_weekly, leaderboard_fastest from anon, authenticated;
grant select on my_matches to authenticated;
grant select on leaderboard_all_time, leaderboard_weekly, leaderboard_fastest to anon, authenticated;
revoke all on trainer_case_stats from anon, authenticated;
grant select on trainer_case_stats to authenticated;

-- ===========================================================================
-- Glicko-2 (see docs/RATING.md)
-- ===========================================================================
create or replace function glicko2_f(x double precision, delta double precision, phi double precision,
  v double precision, a double precision, tau double precision) returns double precision
language sql immutable as $$
  select (exp(x) * (delta*delta - phi*phi - v - exp(x))) / (2 * power(phi*phi + v + exp(x), 2))
       - (x - a) / (tau*tau);
$$;

create or replace function glicko2_update(
  r double precision, rd double precision, sigma double precision,
  rj double precision, rdj double precision, s double precision,
  out r_new double precision, out rd_new double precision, out sigma_new double precision
) language plpgsql immutable set search_path = public as $$
declare
  tau   constant double precision := 0.5;
  scale constant double precision := 173.7178;
  eps   constant double precision := 1e-6;
  mu   double precision := (r - 1500) / scale;
  phi  double precision := rd / scale;
  muj  double precision := (rj - 1500) / scale;
  phij double precision := rdj / scale;
  g double precision; e double precision; v double precision; delta double precision;
  a double precision; aa double precision; bb double precision; c double precision;
  fa double precision; fb double precision; fc double precision; k int;
  phistar double precision; phinew double precision; munew double precision;
begin
  g := 1 / sqrt(1 + 3 * phij * phij / (pi() * pi()));
  e := 1 / (1 + exp(-g * (mu - muj)));
  v := 1 / (g * g * e * (1 - e));
  delta := v * g * (s - e);
  a := ln(sigma * sigma);
  aa := a;
  if delta * delta > phi * phi + v then
    bb := ln(delta * delta - phi * phi - v);
  else
    k := 1;
    while glicko2_f(a - k * tau, delta, phi, v, a, tau) < 0 loop k := k + 1; end loop;
    bb := a - k * tau;
  end if;
  fa := glicko2_f(aa, delta, phi, v, a, tau);
  fb := glicko2_f(bb, delta, phi, v, a, tau);
  while abs(bb - aa) > eps loop
    c  := aa + (aa - bb) * fa / (fb - fa);
    fc := glicko2_f(c, delta, phi, v, a, tau);
    if fc * fb <= 0 then aa := bb; fa := fb; else fa := fa / 2; end if;
    bb := c; fb := fc;
  end loop;
  sigma_new := exp(aa / 2);
  phistar   := sqrt(phi * phi + sigma_new * sigma_new);
  phinew    := 1 / sqrt(1 / (phistar * phistar) + 1 / v);
  munew     := mu + phinew * phinew * g * (s - e);
  r_new     := munew * scale + 1500;
  rd_new    := least(350, greatest(30, phinew * scale));
end $$;


-- ===========================================================================
-- Internal: resolution (service role / other functions only)
-- ===========================================================================
create or replace function resolve_match_if_ready(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m matches%rowtype; sa solves%rowtype; sb solves%rowtype;
  score_a double precision;
  ra double precision; rda double precision; va double precision;
  rb double precision; rdb double precision; vb double precision;
  na record; nb record; w uuid;
begin
  -- Row lock serializes concurrent submits: the second waiter re-reads after the first commits.
  select * into m from matches where id = p_match for update;
  if not found or m.status <> 'both_claimed' then return; end if;
  select * into sa from solves where match_id = p_match and user_id = m.player_a;
  select * into sb from solves where match_id = p_match and user_id = m.player_b;
  if sa.id is null or sb.id is null then return; end if;

  score_a := case
    when sa.dnf and sb.dnf then 0.5
    when sa.dnf then 0
    when sb.dnf then 1
    when abs(sa.time_ms - sb.time_ms) <= 10 then 0.5
    when sa.time_ms < sb.time_ms then 1
    else 0 end;
  w := case when score_a = 1 then m.player_a when score_a = 0 then m.player_b end;

  -- Lock both profiles in id order. Locking player_a then player_b could deadlock when two matches
  -- with the same players in swapped roles resolve at once.
  perform 1 from profiles where id in (m.player_a, m.player_b) order by id for update;
  select rating, effective_rd(rd, rating_updated_at), volatility into ra, rda, va from profiles where id = m.player_a;
  select rating, effective_rd(rd, rating_updated_at), volatility into rb, rdb, vb from profiles where id = m.player_b;
  -- Both updates use pre-match values.
  select * into na from glicko2_update(ra, rda, va, rb, rdb, score_a);
  select * into nb from glicko2_update(rb, rdb, vb, ra, rda, 1 - score_a);

  update profiles set rating = na.r_new, rd = na.rd_new, volatility = na.sigma_new, rating_updated_at = now(),
    wins = wins + (score_a = 1)::int, losses = losses + (score_a = 0)::int, draws = draws + (score_a = 0.5)::int
   where id = m.player_a;
  update profiles set rating = nb.r_new, rd = nb.rd_new, volatility = nb.sigma_new, rating_updated_at = now(),
    wins = wins + (score_a = 0)::int, losses = losses + (score_a = 1)::int, draws = draws + (score_a = 0.5)::int
   where id = m.player_b;

  insert into rating_history (user_id, match_id, outcome, rating_before, rating_after, rd_after) values
    (m.player_a, p_match, (case score_a when 1 then 'win' when 0 then 'loss' else 'draw' end)::outcome_t, ra, na.r_new, na.rd_new),
    (m.player_b, p_match, (case score_a when 0 then 'win' when 1 then 'loss' else 'draw' end)::outcome_t, rb, nb.r_new, nb.rd_new);

  update matches set status = 'resolved', winner = w, resolved_at = now() where id = p_match;
end $$;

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

create or replace function resolve_round_if_ready(p_round uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  rr room_rounds%rowtype; rm rooms%rowtype;
  total int; done_cnt int; w uuid; t1 int; t2 int; n int; complete boolean;
begin
  select * into rr from room_rounds where id = p_round for update;   -- serializes concurrent submits
  if not found or rr.resolved_at is not null then return; end if;
  select count(*), count(finished_at) into total, done_cnt from participants where room_round_id = p_round;
  if total < 2 or done_cnt < total then return; end if;

  select user_id, time_ms into w, t1 from solves
   where room_round_id = p_round and not dnf order by time_ms limit 1;
  select time_ms into t2 from solves
   where room_round_id = p_round and not dnf order by time_ms offset 1 limit 1;
  if t2 is not null and t2 - t1 <= 10 then w := null; end if;          -- within 0.01s = draw
  update room_rounds set winner = w, resolved_at = now() where id = p_round;

  select * into rm from rooms where id = rr.room_id for update;
  select count(*) into n from room_rounds where room_id = rm.id and resolved_at is not null;
  complete := case rm.format
    when 'single' then n >= 1
    when 'ao5'    then n >= 5
    else n >= 3 or exists (select 1 from room_rounds where room_id = rm.id and winner is not null
                           group by winner having count(*) >= 2)                -- bo3: first to 2
  end;
  update rooms set status = (case when complete then 'finished' else 'lobby' end)::room_status,
                   last_activity_at = now()
   where id = rm.id;
  -- The calling route handler broadcasts round_result / match_result.
end $$;

-- Submit a verified solve. Called ONLY by the server (service role) after engine verification,
-- and by housekeeping() for timeouts.
create or replace function solve_submit(
  p_participant uuid, p_dnf boolean, p_time_ms int, p_qtm int, p_htm int,
  p_inspection_ms int, p_moves jsonb, p_flags text[]
) returns uuid language plpgsql security definer set search_path = public as $$
declare p participants%rowtype; sv uuid; scr text; puz puzzle_t; md text;
begin
  select * into p from participants where id = p_participant for update;
  if not found then raise exception 'no participant'; end if;
  if p.finished_at is not null then raise exception 'already submitted'; end if;

  if not p_dnf and now() > p.deadline_at then          -- late submissions count as DNF
    p_dnf := true; p_time_ms := null; p_flags := array_append(coalesce(p_flags, '{}'), 'LATE');
  end if;
  -- Inspection is enforced here, never trusted from the client: reveal (started_at) to submit,
  -- minus the solve itself, may not exceed 15s inspection + 5s slack for network / cold starts.
  if not p_dnf and extract(epoch from (now() - p.started_at)) * 1000 - p_time_ms > 15000 + 5000 then
    p_dnf := true; p_flags := array_append(coalesce(p_flags, '{}'), 'INSPECTION');
  end if;
  if p_dnf then p_time_ms := null; end if;

  if p.match_id is not null then
    select scramble, puzzle into scr, puz from matches where id = p.match_id;
    md := 'ranked';
  elsif p.room_round_id is not null then
    select rr.scramble, r.puzzle into scr, puz
      from room_rounds rr join rooms r on r.id = rr.room_id where rr.id = p.room_round_id;
    md := 'live';
  elsif p.daily_event_id is not null then
    select scrambles[p.attempt_idx + 1], puzzle into scr, puz from daily_events where id = p.daily_event_id;
    md := 'daily';
  else
    select scramble, puzzle into scr, puz from challenges where id = p.challenge_id;
    md := 'challenge';
  end if;

  insert into solves (participant_id, match_id, room_round_id, daily_event_id, attempt_idx, challenge_id, user_id,
                      puzzle, scramble, dnf, time_ms, qtm, htm, tps, inspection_ms, moves, flags, mode)
  values (p.id, p.match_id, p.room_round_id, p.daily_event_id, p.attempt_idx, p.challenge_id, p.user_id,
          puz, scr, p_dnf, p_time_ms,
          coalesce(p_qtm, 0), coalesce(p_htm, 0),
          case when p_dnf or coalesce(p_time_ms, 0) = 0 then null else p_qtm / (p_time_ms / 1000.0) end,
          p_inspection_ms, coalesce(p_moves, '[]'::jsonb), coalesce(p_flags, '{}'), md)
  returning id into sv;

  update participants set finished_at = now() where id = p.id;

  if p.match_id is not null then perform resolve_match_if_ready(p.match_id);
  elsif p.room_round_id is not null then perform resolve_round_if_ready(p.room_round_id); end if;
  -- After resolving: resolution locks both profiles in id order, so touching our own profile
  -- first would reintroduce the deadlock.
  if not p_dnf and p.challenge_id is null then          -- challenge solves don't count toward best single
    update profiles set best_single_ms = least(coalesce(best_single_ms, p_time_ms), p_time_ms) where id = p.user_id;
  end if;
  return sv;
end $$;

-- Solo solve (signed-in users). Called ONLY by the server after verification.
create or replace function solo_submit(
  p_user uuid, p_scramble text, p_time_ms int, p_qtm int, p_htm int,
  p_inspection_ms int, p_moves jsonb, p_flags text[]
) returns uuid language plpgsql security definer set search_path = public as $$
declare sv uuid;
begin
  insert into solves (user_id, scramble, dnf, time_ms, qtm, htm, tps, inspection_ms, moves, flags, mode)
  values (p_user, p_scramble, false, p_time_ms, p_qtm, p_htm,
          case when p_time_ms > 0 then p_qtm / (p_time_ms / 1000.0) end,
          p_inspection_ms, p_moves, coalesce(p_flags, '{}'), 'solo')
  returning id into sv;
  return sv;
end $$;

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

-- ===========================================================================
-- Client RPCs: async ranked
-- ===========================================================================
-- Join an open match near my rating, or create one. Returns match id (never the scramble).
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

-- Reveal the scramble. Creates the participant row: this is the commitment.
-- Can only be called once per player per match; a second call (refresh, new tab) fails,
-- and the abandoned solve becomes a DNF at its deadline.
create or replace function match_start(p_match uuid)
returns table (participant_id uuid, scramble text, started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m matches%rowtype; pid uuid; st timestamptz;
begin
  select * into m from matches where id = p_match for update;
  -- IS DISTINCT FROM: player_b is NULL on an open match, and NULL <> me is NULL, not true.
  if not found or me is null
     or (m.player_a is distinct from me and m.player_b is distinct from me) then
    raise exception 'not your match';
  end if;
  if m.status not in ('open', 'both_claimed') then raise exception 'match not startable'; end if;
  if exists (select 1 from participants p where p.match_id = p_match and p.user_id = me) then
    raise exception 'already started';
  end if;
  insert into participants as pr (match_id, user_id) values (p_match, me)
  returning pr.id, pr.started_at into pid, st;
  return query select pid, m.scramble, st;
end $$;

-- ===========================================================================
-- Daily Scramble / Daily Comp
-- ===========================================================================
-- Create today's and tomorrow's events if missing (housekeeping, every minute; retries
-- until the scramble pool can supply them).
-- The Daily's day runs midnight to midnight in this zone (California time, DST included).
create or replace function daily_zone() returns text
language sql immutable as $$ select 'America/Los_Angeles'::text $$;

-- Today's Daily day.
create or replace function daily_today() returns date
language sql stable as $$ select (now() at time zone daily_zone())::date $$;

create or replace function ensure_daily_events() returns void
language plpgsql security definer set search_path = public as $$
declare d date; k daily_kind; n int; arr text[];
begin
  for d in select daily_today() + i from generate_series(0, 1) i loop
    foreach k in array enum_range(null::daily_kind) loop
      continue when exists (select 1 from daily_events where day = d and kind = k);
      n := case k when 'comp' then 5 else 1 end;
      arr := take_scrambles('333', n);
      continue when arr is null;
      insert into daily_events (day, kind, number, scrambles, starts_at, ends_at)
      values (d, k, coalesce((select max(number) from daily_events where kind = k), 0) + 1, arr,
              d::timestamp at time zone daily_zone(), (d + 1)::timestamp at time zone daily_zone())
      on conflict do nothing;
    end loop;
  end loop;
end $$;

-- Client RPC: start your next attempt of today's event. An unfinished earlier attempt (refresh,
-- closed tab) is recorded as DNF first; clients flush pending submissions before calling this.
-- The Daily Comp needs an account; the Daily Scramble works for guests (anonymous auth).
create or replace function daily_start(p_kind daily_kind)
returns table (participant_id uuid, scramble text, attempt_idx int, started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); e daily_events%rowtype; n int; stale uuid; pid uuid; st timestamptz;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if p_kind = 'comp' and coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'sign in to play the daily comp';
  end if;
  select * into e from daily_events d where d.kind = p_kind and now() >= d.starts_at and now() < d.ends_at;
  if not found then raise exception 'no event today'; end if;
  perform pg_advisory_xact_lock(hashtext('daily:' || me::text || e.id::text));

  for stale in select p.id from participants p
                where p.daily_event_id = e.id and p.user_id = me and p.finished_at is null loop
    perform solve_submit(stale, true, null, 0, 0, null, '[]'::jsonb, array['ABANDONED']);
  end loop;

  select count(*) into n from participants p where p.daily_event_id = e.id and p.user_id = me;
  if n >= cardinality(e.scrambles) then raise exception 'already completed'; end if;

  insert into participants as pr (daily_event_id, attempt_idx, user_id, deadline_at)
  values (e.id, n, me, least(now() + interval '10 minutes', e.ends_at))
  returning pr.id, pr.started_at into pid, st;
  return query select pid, e.scrambles[n + 1], n, st;
end $$;

-- Public RPC: a day's leaderboard (default today). Ranks complete averages first, then DNF
-- averages, then incomplete; ties by best single. Per-solve times only once the caller has
-- finished all attempts, or the day is over. Guests show as "Guest 1234" (stable per account).
create or replace function daily_leaderboard(p_kind daily_kind, p_day date default null, p_limit int default 100)
returns table (rank bigint, user_id uuid, name text, is_guest boolean, attempts int,
               ao5_ms int, best_ms int, dnfs int, complete boolean, times int[])
language sql stable security definer set search_path = public as $$
  with e as (
    select * from daily_events where kind = p_kind and day = coalesce(p_day, daily_today())
  ), r as (
    select s.user_id, count(*)::int as attempts,
           array_agg(case when s.dnf then null else s.time_ms end order by s.attempt_idx) as times,
           min(s.time_ms) filter (where not s.dnf) as best_ms,
           (count(*) filter (where s.dnf))::int as dnfs
      from solves s join e on s.daily_event_id = e.id
     where not exists (select 1 from daily_removals x where x.event_id = e.id and x.user_id = s.user_id)
     group by s.user_id
  ), c as (
    select r.*, r.attempts = (select cardinality(scrambles) from e) as complete,
           case when (select cardinality(scrambles) from e) = 5 and r.attempts = 5 then wca_ao5(r.times) end as ao5_ms
      from r
  )
  select rank() over (order by c.complete desc, (c.ao5_ms is null), c.ao5_ms, c.best_ms nulls last),
         c.user_id, coalesce(p.username, 'Guest ' || (abs(hashtext(p.id::text)) % 9000 + 1000)), p.is_guest,
         c.attempts, c.ao5_ms, c.best_ms, c.dnfs, c.complete,
         case when daily_done((select id from e)) or (select ends_at from e) <= now() then c.times end
    from c join profiles p on p.id = c.user_id
   order by 1, c.user_id
   limit p_limit;
$$;

-- Client RPC: the caller's rank and the field size (for "Top 18%" share text).
create or replace function daily_my_rank(p_kind daily_kind, p_day date default null)
returns table (rank bigint, total bigint)
language sql stable security definer set search_path = public as $$
  select (select l.rank from daily_leaderboard(p_kind, p_day, 1000000) l where l.user_id = auth.uid()),
         (select count(*) from daily_leaderboard(p_kind, p_day, 1000000));
$$;

-- Public RPC: consecutive Daily days with a completed (not removed) event of this kind, counting
-- back from today, or from yesterday while today's isn't done yet. Shows on profiles.
create or replace function daily_streak(p_user uuid, p_kind daily_kind) returns int
language sql stable security definer set search_path = public as $$
  with done as (
    select e.day from daily_events e
     where e.kind = p_kind
       and (select count(*) from solves s where s.daily_event_id = e.id and s.user_id = p_user) = cardinality(e.scrambles)
       and not exists (select 1 from daily_removals x where x.event_id = e.id and x.user_id = p_user)
  ), anchor as (
    select case when exists (select 1 from done where day = daily_today())
                then daily_today()
                else daily_today() - 1 end as a
  )
  select count(*)::int from (
    select day, row_number() over (order by day desc) as n from done where day <= (select a from anchor)
  ) x where x.day = (select a from anchor) - (x.n - 1)::int;
$$;

-- ===========================================================================
-- Challenge links
-- ===========================================================================
-- Client RPC: a challenge link for one of my finished solves. Only scrambles that can't
-- affect a competition any more: solo, other challenges, resolved ranked matches, resolved
-- live rounds, past days' daily solves. Never a DNF. Returns the 8-character code.
create or replace function challenge_create(p_solve uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); s solves%rowtype; ok boolean;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  select * into s from solves where id = p_solve;
  if not found or s.user_id is distinct from me then raise exception 'not your solve'; end if;
  if s.dnf then raise exception 'cannot challenge with a DNF'; end if;
  ok := case s.mode
    when 'solo'      then true
    when 'challenge' then true
    when 'ranked'    then exists (select 1 from matches where id = s.match_id and status = 'resolved')
    when 'live'      then exists (select 1 from room_rounds where id = s.room_round_id and resolved_at is not null)
    when 'daily'     then exists (select 1 from daily_events where id = s.daily_event_id and ends_at <= now())
    else false end;
  if not ok then raise exception 'scramble still in play'; end if;
  -- The same solve again: hand back its link.
  select code into c from challenges where source_solve_id = s.id and creator = me and expires_at > now()
   order by created_at desc limit 1;
  if c is not null then return c; end if;
  if (select count(*) from challenges where creator = me and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate limited';
  end if;
  loop
    b := uuid_send(gen_random_uuid()); c := '';
    for i in 0..7 loop c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1); end loop;
    exit when not exists (select 1 from challenges where code = c);
  end loop;
  insert into challenges (code, creator, source_solve_id, puzzle, scramble)
  values (c, me, s.id, s.puzzle, s.scramble);
  return c;
end $$;

-- Public RPC: what a challenge landing page shows (logged out too). Never the scramble.
create or replace function challenge_info(p_code text)
returns table (challenge_id uuid, creator_id uuid, creator_username text, creator_time_ms int, puzzle puzzle_t,
               expires_at timestamptz, attempts bigint, expired boolean, source_solve_id uuid)
language sql stable security definer set search_path = public as $$
  select c.id, c.creator, p.username, s.time_ms, c.puzzle, c.expires_at,
         (select count(*) from participants pa where pa.challenge_id = c.id and pa.finished_at is not null),
         c.expires_at <= now(), c.source_solve_id
    from challenges c join profiles p on p.id = c.creator join solves s on s.id = c.source_solve_id
   where c.code = upper(p_code);
$$;

-- Client RPC (guests too): take a challenge. One attempt per person; not your own; not a
-- scramble you've already seen (solved, or started in another challenge).
create or replace function challenge_start(p_code text)
returns table (participant_id uuid, scramble text, started_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c challenges%rowtype; pid uuid; st timestamptz;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into c from challenges where code = upper(p_code);
  if not found then raise exception 'challenge not found'; end if;
  if c.expires_at <= now() then raise exception 'challenge expired'; end if;
  if c.creator = me then raise exception 'cannot take your own challenge'; end if;
  if exists (select 1 from participants where challenge_id = c.id and user_id = me) then
    raise exception 'already attempted';
  end if;
  if exists (select 1 from solves sv where sv.user_id = me and sv.scramble = c.scramble)
     or exists (select 1 from participants pa join challenges c2 on c2.id = pa.challenge_id
                 where pa.user_id = me and c2.scramble = c.scramble) then
    raise exception 'you have already seen this scramble';
  end if;
  insert into participants as pr (challenge_id, user_id) values (c.id, me)
  returning pr.id, pr.started_at into pid, st;
  return query select pid, c.scramble, st;
end $$;

-- Public RPC: a challenge's results, the creator's target time included. Guests show as
-- "Guest 1234", as on daily leaderboards.
create or replace function challenge_results(p_code text)
returns table (rank bigint, user_id uuid, name text, is_guest boolean, time_ms int, dnf boolean, is_creator boolean)
language sql stable security definer set search_path = public as $$
  with c as (select * from challenges where code = upper(p_code)),
  r as (
    select s.user_id, s.time_ms, s.dnf, true as is_creator from solves s, c where s.id = c.source_solve_id
    union all
    select s.user_id, s.time_ms, s.dnf, false from solves s, c where s.challenge_id = c.id
  )
  select rank() over (order by r.dnf, r.time_ms), r.user_id,
         coalesce(p.username, 'Guest ' || (abs(hashtext(p.id::text)) % 9000 + 1000)), p.is_guest,
         r.time_ms, r.dnf, r.is_creator
    from r join profiles p on p.id = r.user_id
   order by 1, r.is_creator desc;
$$;

-- ===========================================================================
-- Client RPCs: live rooms
-- ===========================================================================
-- Internal: a fresh 6-char room code from a 31-char alphabet with no 0/O/1/I/L.
create or replace function new_room_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text;
begin
  loop
    b := uuid_send(gen_random_uuid());           -- bytes 0..5 of a v4 UUID are fully random
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = c);
  end loop;
  return c;
end $$;

create or replace function room_create(p_format room_format default 'single')
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text; rid uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if coalesce((select is_guest from profiles where id = me), true) then
    raise exception 'guests cannot create rooms';
  end if;
  if (select count(*) from rooms where host = me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate limited';
  end if;
  c := new_room_code();
  insert into rooms (code, host, format) values (c, me, p_format) returning id into rid;
  insert into room_players (room_id, user_id) values (rid, me);
  return c;
end $$;

-- Guests (anonymous auth) may join.
create or replace function room_join(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r rooms%rowtype; n int;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into r from rooms where code = upper(p_code) for update;
  if not found or r.status = 'expired' then raise exception 'room not found'; end if;
  if exists (select 1 from room_players where room_id = r.id and user_id = me) then
    update room_players set last_seen_at = now() where room_id = r.id and user_id = me;
    return r.id;
  end if;
  if r.status <> 'lobby' then raise exception 'room closed'; end if;
  select count(*) into n from room_players where room_id = r.id;
  if n >= r.max_players then raise exception 'room full'; end if;
  insert into room_players (room_id, user_id) values (r.id, me);
  update rooms set last_activity_at = now() where id = r.id;
  return r.id;
end $$;

-- Returns true when everyone is ready; the client then calls POST /api/room/start.
create or replace function room_ready(p_code text, p_ready boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); rid uuid; all_ready boolean;
begin
  select id into rid from rooms where code = upper(p_code) and status = 'lobby';
  if rid is null then raise exception 'room not in lobby'; end if;
  update room_players set ready = p_ready, last_seen_at = now() where room_id = rid and user_id = me;
  if not found then raise exception 'not a member'; end if;
  update rooms set last_activity_at = now() where id = rid;
  select count(*) >= 2 and bool_and(ready) into all_ready from room_players where room_id = rid;
  return coalesce(all_ready, false);
end $$;

-- Client RPC: "I'm still here." Sent every ~10s during a round; /api/room/forfeit only
-- DNFs a player whose last heartbeat is over 30s old (the server can't read Presence).
create or replace function room_heartbeat(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update room_players rp set last_seen_at = now()
    from rooms r where r.id = rp.room_id and r.code = upper(p_code) and rp.user_id = auth.uid();
  if not found then raise exception 'not a member'; end if;
end $$;

-- Client RPC: the host picks the format in the lobby, before the first round. Resets ready.
create or replace function room_set_format(p_code text, p_format room_format) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype;
begin
  select * into r from rooms where code = upper(p_code) for update;
  if not found then raise exception 'room not found'; end if;
  if r.host is distinct from auth.uid() then raise exception 'only the host can change the format'; end if;
  if r.status <> 'lobby' or exists (select 1 from room_rounds where room_id = r.id) then
    raise exception 'format is locked once the match starts';
  end if;
  update rooms set format = p_format, last_activity_at = now() where id = r.id;
  update room_players set ready = false where room_id = r.id;
end $$;

-- Server only (POST /api/room/rematch): new room, same players and format. Idempotent:
-- both players clicking Rematch land in the same new room.
create or replace function room_rematch(p_code text, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype; c text; nid uuid;
begin
  select * into r from rooms where code = upper(p_code) for update;
  if not found then raise exception 'room not found'; end if;
  if not exists (select 1 from room_players where room_id = r.id and user_id = p_user) then
    raise exception 'not a member';
  end if;
  if r.status <> 'finished' then raise exception 'match not finished'; end if;
  if r.rematch_code is not null then return r.rematch_code; end if;
  c := new_room_code();
  insert into rooms (code, host, format, puzzle, max_players) values (c, p_user, r.format, r.puzzle, r.max_players)
  returning id into nid;
  insert into room_players (room_id, user_id) select nid, user_id from room_players where room_id = r.id;
  update rooms set rematch_code = c where id = r.id;
  return c;
end $$;

-- Server only (POST /api/room/start): create the next round, everyone inspects from starts_at.
create or replace function room_start_round(p_code text) returns room_rounds
language plpgsql security definer set search_path = public as $$
declare r rooms%rowtype; s_id bigint; s_text text; rr room_rounds%rowtype; n int;
begin
  select * into r from rooms where code = upper(p_code) for update;
  if not found or r.status <> 'lobby' then raise exception 'room not in lobby'; end if;
  if not (select count(*) >= 2 and bool_and(ready) from room_players where room_id = r.id) then
    raise exception 'not all ready';
  end if;
  select id, scramble into s_id, s_text from scrambles
   where puzzle = r.puzzle and not used order by id limit 1 for update skip locked;
  if s_id is null then raise exception 'scramble pool empty'; end if;
  update scrambles set used = true where id = s_id;

  select coalesce(max(round_no), 0) + 1 into n from room_rounds where room_id = r.id;
  insert into room_rounds (room_id, round_no, scramble, starts_at)
  values (r.id, n, s_text, now() + interval '3 seconds')
  returning * into rr;
  insert into participants (room_round_id, user_id, started_at, deadline_at)
    select rr.id, user_id, rr.starts_at, rr.starts_at + interval '10 minutes'
      from room_players where room_id = r.id;
  update rooms set status = 'racing', last_activity_at = now() where id = r.id;
  update room_players set ready = false where room_id = r.id;
  return rr;
end $$;

-- Client RPC: the round's scramble, refused until starts_at so nobody sees it during the countdown.
-- Clients call it at starts_at (server-time corrected) and retry every 50ms on 'too early'.
create or replace function room_round_scramble(p_round uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare rr room_rounds%rowtype;
begin
  select * into rr from room_rounds where id = p_round;
  if not found or not exists (select 1 from participants
                               where room_round_id = p_round and user_id = auth.uid()) then
    raise exception 'not your round';
  end if;
  if now() < rr.starts_at then raise exception 'too early'; end if;
  return rr.scramble;
end $$;

-- ===========================================================================
-- Housekeeping (pg_cron, every minute)
-- ===========================================================================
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

  -- 6. Daily events for today and tomorrow (retried every minute until the pool can supply them).
  perform ensure_daily_events();
end $$;

-- ===========================================================================
-- Realtime authorization (live room channels)
-- ===========================================================================
-- Room channels are private: supabase.channel(`room:${code}`, { config: { private: true } }).
-- Members may receive broadcasts and presence on their room's topic and track their own presence.
-- There is no insert policy for broadcasts, so clients can't send round_start / round_result;
-- only the server (service role, bypasses RLS) can. Also turn OFF "Allow public access" in the
-- project's Realtime settings, or a client could open a public channel with the same name.
create or replace function is_room_member_code(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rooms r join room_players rp on rp.room_id = r.id
                  where r.code = upper(p_code) and rp.user_id = auth.uid());
$$;

create policy room_members_receive on realtime.messages for select to authenticated
  using (realtime.topic() like 'room:%'
         and realtime.messages.extension in ('broadcast', 'presence')
         and public.is_room_member_code(split_part(realtime.topic(), ':', 2)));
create policy room_members_track_presence on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'room:%'
              and realtime.messages.extension = 'presence'
              and public.is_room_member_code(split_part(realtime.topic(), ':', 2)));

-- ===========================================================================
-- Account deletion (docs/SPEC.md § 5; privacy policy "How long we keep data")
-- ===========================================================================
-- Profiles aren't foreign-keyed to auth.users, so one placeholder profile can stand
-- in for deleted accounts in finished matches. These triggers keep them in step.
create or replace function handle_user_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from profiles where id = old.id;
  return old;
end $$;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function handle_user_deleted();

-- The "deleted player" placeholder. No login, no username (so never on leaderboards).
insert into profiles (id, is_guest) values ('00000000-0000-0000-0000-000000000000', false) on conflict (id) do nothing;

-- Server only (POST /api/account/delete). One transaction: cancel unfinished ranked
-- matches; credit finished ranked matches and resolved live rounds to the placeholder
-- (opponents keep their history and ratings); delete everything else, then the login.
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

-- ===========================================================================
-- Function privileges
-- ===========================================================================
revoke execute on all functions in schema public from public, anon, authenticated;

-- Client-callable
grant execute on function ranked_enqueue(puzzle_t), match_start(uuid),
  room_create(room_format), room_join(text), room_ready(text, boolean), room_round_scramble(uuid),
  room_heartbeat(text), room_set_format(text, room_format)
  to authenticated;
-- Used inside RLS policies, so the querying role needs it
grant execute on function is_room_member(uuid), is_room_member_code(text) to anon, authenticated;
-- Register form (signed out)
grant execute on function username_available(text) to anon, authenticated;
grant execute on function has_password() to authenticated;
-- Used by the leaderboard views (security_invoker), so the querying role needs it
grant execute on function effective_rd(double precision, timestamptz) to anon, authenticated;
grant execute on function leaderboard_rd_cutoff() to anon, authenticated;
grant execute on function daily_zone(), daily_today() to anon, authenticated;
-- Daily leaderboards and streaks are public (they work logged out)
grant execute on function wca_ao5(int[]), daily_leaderboard(daily_kind, date, int),
  daily_streak(uuid, daily_kind) to anon, authenticated;
-- Used inside RLS policies
grant execute on function daily_done(uuid) to anon, authenticated;
-- Signed in (guests too, via anonymous auth)
grant execute on function daily_start(daily_kind), daily_my_rank(daily_kind, date) to authenticated;
-- Challenge links: landing info and results are public; creating and taking need a session
grant execute on function challenge_info(text), challenge_results(text) to anon, authenticated;
grant execute on function can_see_challenge(uuid), challenge_source_visible(uuid) to anon, authenticated;
grant execute on function challenge_create(uuid), challenge_start(text) to authenticated;
-- Ranked page and profiles: anyone's leaderboard place
grant execute on function player_rank(uuid) to anon, authenticated;
-- Stats page: your percentiles (accounts; guests get null)
grant execute on function stats_percentiles(text) to authenticated;
-- Premium: has_premium is used inside RLS policies; the teaser is counts only
grant execute on function has_premium(uuid) to anon, authenticated;
grant execute on function analysis_teaser() to authenticated;
-- Server only (route handlers with the service role key)
grant execute on function solve_submit(uuid, boolean, int, int, int, int, jsonb, text[]),
  solo_submit(uuid, text, int, int, int, int, jsonb, text[]),
  room_start_round(text), room_rematch(text, uuid), housekeeping(), delete_account(uuid),
  resolve_vs_ghost(uuid), ensure_daily_events(), take_scrambles(puzzle_t, int),
  billing_sync(uuid, text, text, text, timestamptz), analysis_backlog(int),
  admin_review_solve(uuid, text, uuid)
  to service_role;

-- ===========================================================================
-- Realtime: Postgres Changes
-- ===========================================================================
-- Result toasts subscribe to INSERTs on their own rating_history rows (filter user_id=eq.<me>):
-- every resolved ranked match writes one per player. Never publish matches, solves or room_rounds;
-- they hold scrambles, flags and unresolved solves.
alter publication supabase_realtime add table rating_history;

-- ===========================================================================
-- Cron
-- ===========================================================================
select cron.schedule('vcl-housekeeping', '* * * * *', $$select public.housekeeping()$$);

-- Scramble pool refill: every 5 min, while fewer than 500 are unused, POST the app's
-- refill route (idempotent on its own). The bearer is the service role key, read from
-- Vault (secret 'service_role_key', created out of band, never in a migration).
select cron.schedule('vcl-scramble-refill', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://virtualcubeleague.com/api/admin/scrambles/refill',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
    body := jsonb_build_object('count', 100),
    timeout_milliseconds := 30000)              -- 100 random-state scrambles take ~5s
  where (select count(*) from public.scrambles where not used) < 500;
$$);
