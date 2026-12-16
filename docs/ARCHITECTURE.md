# VCL Architecture

## 1. High-level

```
Browser (Next.js client)
  ├─ src/engine        pure cube logic (shared with server)
  ├─ src/renderer      three.js cube
  └─ supabase-js       auth, RLS reads, realtime channels
          │
          ▼
Vercel (Next.js App Router)
  ├─ Route handlers / Server Actions   thin: validate, call RPC
  ├─ src/engine (same code)            replay verification
  └─ /api/admin/scrambles/refill       cubing.js random-state scrambles (Node)
          │                                   ▲
          ▼                                   │ pg_cron + pg_net, every 5 min
Supabase                                      │
  ├─ Postgres + RLS       all state; SQL functions for atomic ops & ratings
  ├─ Auth                 email + password, Google, anonymous
  ├─ Realtime             Broadcast + Presence for live rooms (private channels)
  └─ pg_cron              housekeeping (every minute), scramble refill
```

Design goals, in priority order: fairness (server verifies everything),
cheap at scale (client does the heavy work), simple (no extra services).

## 2. Why this shape

- The expensive part (rendering, input, cube logic) runs in the browser.
- Each solve costs the server one RPC call and ~2KB of storage. Thousands of
  daily players fit on Supabase Pro + Vercel Pro.
- Live mode sends only a handful of events per match (ready, start, finished),
  so Supabase Realtime Broadcast is enough. No WebSocket server, no Durable
  Objects. If live mode later needs move streaming, swap in PartyKit/Cloudflare
  Durable Objects behind the same `LiveRoomTransport` interface.

## 3. Core data flow

### 3.1 Async Ranked — join or create

```
client ──rpc ranked_enqueue()──▶ Postgres
   function (security definer):
     0. advisory lock per user (no double-click races); if I have an
        unfinished match, return it (idempotent)
     1. SELECT open match m
        WHERE m.puzzle='333' AND m.status='open'
          AND m.player_a <> me
          AND creator has pressed Start (participant row exists;
              they may be solving, finished, or DNF — claimer can't tell)
          AND abs(m.rating_a - my_rating) <= window(m.created_at)
          AND m.player_a <> my_last_opponent
          AND NOT EXISTS (a solve of mine with the same scramble)
        ORDER BY abs(rating diff), created_at
        LIMIT 1 FOR UPDATE SKIP LOCKED;
     2. if found: UPDATE match SET player_b=me, rating_b=my_rating,
                  status='both_claimed' RETURNING id
     3. else, a ghost: the closest-rated clean solve (±200 at the time) in a
        match resolved in the last 90 days whose scramble I haven't seen and
        that has no live match (unique index matches_live_scramble):
                  INSERT match (player_a=me, scramble=<that scramble>,
                  ghost_solve_id, ghost_rating, ghost_rd) RETURNING id
     4. else:     INSERT match (player_a=me, rating_a=my_rating,
                  scramble=<pulled from scramble_pool>) RETURNING id
     3. return match id (scramble NOT returned)
```

`window(created_at)`: ±100 rating for the first 10 min, +50 every 10 min,
capped at ±600.

Scramble pool: a `scrambles` table kept at ≥500 unused by
`POST /api/admin/scrambles/refill` (cubing.js in Node). The `vcl-scramble-refill`
`pg_cron` job (every 5 min) calls it via `pg_net` with the service role key from
Vault (`service_role_key`, created out of band) and a 30s timeout; manual top-up:
`pnpm scrambles:refill`. The
enqueue function pops one atomically, so generation is never in the hot path.

### 3.2 Async Ranked — start (reveal) and submit

```
client ──rpc match_start(match_id)──▶
   inserts participants(match_id, user_id, started_at=now())
   returns {participant_id, scramble, started_at}
   fails if called a second time (refresh / new tab can't re-reveal)
   (column grants: matches.scramble is never client-readable; only this RPC returns it)

client solves locally; engine logs moves

client ──POST /api/solve/submit {participant_id, moves:[{m,t}], inspection_ms}──▶ Next.js route
   1. load match + participant (service role)
   2. verify: replay moves on scramble with src/engine → must be solved
   3. compute time = t_last - t_first; QTM; TPS; flags
   4. wall-clock sanity vs started_at; solve_submit DNFs the solve if
      (now − started_at) − time > 15s inspection + 5s slack
   5. rpc solve_submit(participant_id, dnf, time_ms, qtm, htm, inspection_ms, moves, flags)
        - writes solve row, sets participant.finished_at
        - if both participants finished → resolve_match(match_id)
          (compute winner, Glicko-2 update for both, write rating_history,
           status='resolved')
   6. return {result, opponent_state, rating_delta?}
```

Why the Next.js route instead of pure RPC: replay verification needs the
engine code. Keeping it in TypeScript (one implementation, one test suite)
beats reimplementing cube logic in plpgsql.

### 3.3 Timeouts / DNF
`pg_cron` job every minute (`housekeeping()`):
- participants past `deadline_at` (started + 10 min) with no solve → DNF
  solve, then resolve if the opponent is done.
- open match whose creator never pressed Start within 10 min →
  `cancelled`. (A creator who started and DNF'd stays claimable, so
  abandoning costs rating.)
- claimed match whose claimer never pressed Start within 10 min → claim
  released, match back to `open` (the claimer never saw the scramble).
- matches `open` older than 24h with a ghost → `resolve_vs_ghost()`: rated,
  one-sided, against the ghost (`resolved_vs_ghost`). This runs first.
- other matches `open` older than 24h → `bye` (no rating change; the creator's
  solve becomes a solo solve). If the creator DNF'd, they still take a loss.
- live rooms idle > 2h → `expired`.

Concurrency: `resolve_match_if_ready` / `resolve_round_if_ready` take a row
lock on the match / round first. When both players submit at the same moment,
the second waits, re-reads after the first commits, and resolves exactly once.
Both players' profile rows are locked in id order, so two matches between the
same players in swapped roles can't deadlock.
(Tested in `tests/db/run.sh`.)

### 3.4 Daily Scramble / Daily Comp

```
housekeeping (every minute) ─▶ ensure_daily_events(): today's + tomorrow's
   daily_events, scrambles taken from the ranked pool (take_scrambles)
client ──rpc daily_start(kind)──▶ DNF any unfinished attempt, insert participant
   (daily_event_id, attempt_idx; deadline = min(10 min, end of day)) ─▶ scramble
client ──POST /api/solve/submit──▶ verify ─▶ solve_submit (daily branch, same
   inspection enforcement) ─▶ response with your rank so far
```
Visibility: `daily_leaderboard()` (security definer) is public but returns per-attempt
times only once `daily_done()` or the day is over; the `solves_read_daily` policy uses the
same rule for replays. After the day ends the archive pages read replays with the service
role, since they're public by then.

### 3.5 Stats
Client-side: the Stats pages read the player's own `solves` (RLS, paged 1000 at a time) and
compute averages, PBs and rolling series in a Web Worker (`src/lib/stats/stats.worker.ts`),
so 10k solves with ao1000 don't block the page. `/stats/ranked` is a server component reading
`my_matches`, `rating_history` and the visible solves.

### 3.6 Live Private Match

```
host ──rpc room_create(format)──▶ rooms row, returns code
guest opens /r/{code} ──rpc room_join(code)──▶ adds room_player

both clients subscribe Realtime channel `room:{code}`
   Presence: {user_id, username, ready}
   Broadcast events (server-originated via route handler):
     round_start {round_id, round_no, starts_at (server ts)}   (no scramble)
     player_finished {user_id, round_no}        (no time!)
     round_result {round_no, times, winner, moves_a, moves_b}
     match_result {...}
     rematch {new_room_code}

ready toggle ──rpc room_ready(code, ready)──▶
   when both ready: route handler POST /api/room/start
     picks scramble from pool, writes round row with starts_at = now()+3s,
     broadcasts round_start. Clients run countdown to starts_at
     (client clock corrected by server-time offset measured at subscribe).
   at starts_at each client calls rpc room_round_scramble(round_id), which
     refuses until starts_at, so nobody sees the scramble during the countdown

each client solves; POST /api/solve/submit {participant_id, moves}
   (client reads its own participants row for round_id)
   same verification as ranked; broadcasts player_finished
   when both in: broadcasts round_result with both move logs (for replay)
```

Server broadcasts are sent from route handlers using the service-role
Supabase client (`channel.send` over the REST broadcast endpoint). Room
channels are **private**: RLS on `realtime.messages` lets only members
receive, and lets clients insert presence but never broadcasts, so a player
cannot forge `round_start` or `round_result`. Realtime's "Allow public
access" setting must be off. See `docs/API.md` § Realtime channel.

Disconnect handling: Presence `leave` starts a 30s timer on the *other*
client; if the player hasn't come back, that client calls `/api/room/forfeit`.
The server can't read Presence, so clients send `room_heartbeat` every ~10s
during a round and the server only forfeits a player whose last heartbeat is
over 30s old. Clients also poll room state every 2s (lobby: ready flags, which
the database owns) / 4s (mid-round: results, including rounds the 10-minute
timeout job resolves without a broadcast), and pick up a running round whose
`round_start` they missed. Ready stays disabled until the channel is joined.

## 4. Security model

- RLS on every table. Policies in `supabase/schema.sql`.
- **Grants, not just RLS.** Supabase gives `anon`/`authenticated` full access
  to every public table by default, and a column-level `REVOKE` does nothing
  while that table-wide grant exists. So the schema revokes table-wide access
  and grants back only safe columns. Every new table or column must follow
  the same pattern.
- **Functions.** Postgres grants `EXECUTE` to `PUBLIC` by default. The schema
  revokes everything, then grants client RPCs to `authenticated` and internal
  functions (`solve_submit`, `solo_submit`, `room_start_round`,
  `housekeeping`) to `service_role` only.
- Clients can read: own participants/solves, public profiles, opponents'
  solves once a match/round is resolved (replays), leaderboards, rooms
  they belong to.
- Clients can never read: `matches.scramble`, `room_rounds.scramble`, the
  `scrambles` pool, an opponent's unresolved solve, `solves.flags`.
- Clients never write tables directly, except `profiles.username`,
  `profiles.keymap`, `profiles.settings` on their own row (column grant + RLS).
  All other writes go through `security definer` functions or Next.js route
  handlers using the service role key.
- Live room channels are private (Realtime Authorization): members receive,
  nobody but the server broadcasts.
- Room membership policies use the `is_room_member()` security definer helper;
  a policy on `room_players` that queries `room_players` directly would
  recurse.
- Service role key exists only in Vercel server env (`SUPABASE_SERVICE_ROLE_KEY`),
  never in `NEXT_PUBLIC_*`.
- Rate limits: `ranked_enqueue` max 1 open match per user; `/api/solve/submit`
  max 1 submit per participant; room creation 10/hour/user.

## 5. Client architecture

```
src/engine/
  cube.ts        CubeState (54 facelets), apply(move), isSolved()
  moves.ts       parse/normalize notation: R U' F2 x y' M r u d ...
  keymap.ts      cstimer default + user overrides
  scramble.ts    apply scramble string to a solved cube
  log.ts         MoveLog type, timing helpers, QTM/TPS
  verify.ts      verify(scramble, log) → {ok, time_ms, qtm, flags}
src/renderer/
  CubeRenderer.ts  three.js: 26 cubies, animated quarter turns, move queue
src/components/
  SolveSurface.tsx  owns engine+renderer+keyboard listener; emits onFinish
  Inspection.tsx, Timer.tsx, Results.tsx, Replay.tsx, OpponentStatus.tsx
src/lib/
  supabase/{client,server,admin}.ts
  live/transport.ts   LiveRoomTransport interface + SupabaseRealtime impl
  glicko2.ts          reference impl used in tests to mirror the SQL
```

`SolveSurface` is the one component shared by all three modes. It takes a
scramble and a mode config and emits a `MoveLog` on completion. Modes differ
only in where the scramble comes from and where the log goes.

Input handling: `keydown` on `window` (outside React), ignore repeats, map
`event.code` via keymap, apply the move to the engine immediately (engine
state is authoritative), then hand it to the renderer, which snaps any
in-progress animation to its end and starts the new one in the same frame.
There is no animation queue, so the screen is never more than one move
behind. Timer starts on first mapped keypress. Details: `CUBE_ENGINE.md` § 9.

Layout: every solve screen is the same `CubeStage`: one context line (mode,
opponent, attempt), the scramble, the cube with the timer under it, then the
actions (Start / Ready / Next, hints). Each slot has a fixed minimum height and
every solve page starts it at the same place, so the cube is the same size and
height in every mode (largest square that fits, up to 520px). The stage is
exactly as tall as the window below where it starts; titles, descriptions,
stats and results come after it. While the clock runs (or inspection counts
down) the page doesn't scroll (`html.cube-active`). Guarded by
`tests/e2e/layout.spec.ts`, which also checks the cube matches Solo's on every
solve page.

## 6. Realtime transport interface

```ts
interface LiveRoomTransport {
  join(code: string, me: PresenceState): Promise<void>;
  setReady(ready: boolean): Promise<void>;
  on<E extends keyof RoomEvents>(e: E, h: (p: RoomEvents[E]) => void): () => void;
  presence(): PresenceState[];
  serverTimeOffset(): number; // ms, client clock − server clock
  leave(): Promise<void>;
}
```

Implement once with Supabase Realtime. Everything in `/r/[code]` depends on
this interface only.

## 7. Replays

A replay is just `(scramble, moveLog)` → render. The `Replay` component
instantiates two `CubeRenderer`s and schedules moves by timestamp with a
playback rate. No extra data stored.

## 8. Observability

- Vercel logs for route handlers; log `match_id`, verification result, flags.
- The `solves.flags` column for anti-cheat review (not client-readable);
  `/admin` reads recent flagged solves with the service-role client and
  shows them with replay.
- Vercel Web Analytics (`<Analytics />` in the root layout): cookieless page
  views and visitors, enabled per project in the Vercel dashboard; disclosed in
  the privacy policy.
- PostHog (optional, phase 8) for funnel: landing → solo solve → signup →
  first ranked.

## 9. Environment

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=        # server only
NEXT_PUBLIC_SITE_URL=https://virtualcubeleague.com
```

Local dev: `supabase start` (Docker) gives local Postgres/Auth/Realtime.
