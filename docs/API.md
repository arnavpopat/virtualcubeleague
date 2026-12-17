# API — route handlers, RPCs, realtime events

Two kinds of server entry points:

- **RPC** (`supabase.rpc(...)` from the client): atomic DB operations that
  need no engine code. Defined in `supabase/schema.sql`.
- **Route handlers** (`src/app/api/**/route.ts`): anything that needs the
  cube engine (verification) or the service role (broadcasting). They use
  `createAdminClient()` (service role) after authenticating the caller from
  the cookie session with `createServerClient()`.

All route handlers: JSON in/out, `401` if no session, `400` on validation
(zod), `409` on state conflicts, `422` on failed verification.

## RPCs (client-callable)

| RPC | Args | Returns | Notes |
|---|---|---|---|
| `ranked_enqueue` | `p_puzzle` | match id | Idempotent: returns in-flight match if one exists |
| `match_start` | `p_match` | `{participant_id, scramble, started_at}` (one row) | Creates participant (commitment). Call only when the user clicks Start. A second call raises `already started` |
| `room_create` | `p_format` | room code | |
| `room_join` | `p_code` | room id | Works for anonymous users |
| `room_ready` | `p_code, p_ready` | `all_ready: boolean` | If true, client calls `POST /api/room/start` |
| `room_heartbeat` | `p_code` | void | Members only. Every ~10s during a round; `/api/room/forfeit` relies on it |
| `room_set_format` | `p_code, p_format` | void | Host only, in the lobby, before the first round. Resets ready |
| `room_round_scramble` | `p_round` | scramble string | Participants only. Raises `too early` before `starts_at`; call at `starts_at` (server-time corrected) and retry every 50ms |

Client reads (RLS + column grants): `my_matches` view (includes
`my_participant_id`, `my_started_at`, `my_finished_at`), `participants`
(own), `solves` (own + resolved opponents; no `flags`), `profiles`,
`rating_history`, `leaderboard_all_time`, `leaderboard_weekly`, `rooms`,
`room_players`, `room_rounds` (no `scramble`), `daily_events` (no `scrambles`); daily
`solves` of others once you've finished that day's attempts, or once the day is over.

Clients may `update` only `profiles.username`, `profiles.keymap`, and
`profiles.settings` on their own row. `settings` holds keys from several writers
(`colors`, `animationMs`, `theme`, `notify_weekly`): merge into it
(`src/lib/profileSettings.ts`), never replace it.

### Daily (docs/SPEC.md § 2.4)

| RPC | Who | Notes |
|---|---|---|
| `daily_start(kind)` | authenticated (comp: not guests) | Next attempt of today's event: `{participant_id, scramble, attempt_idx, started_at}`. DNFs an unfinished earlier attempt first (`ABANDONED`). Submit through `POST /api/solve/submit`. |
| `daily_leaderboard(kind, day?, limit?)` | anyone | `rank, user_id, name, is_guest, attempts, ao5_ms, best_ms, dnfs, complete, times`. `times` is null until the caller has finished, or the day is over. Skips admin-removed results. |
| `daily_my_rank(kind, day?)` | authenticated | `{rank, total}` |
| `daily_streak(user, kind)` | anyone | consecutive completed days |

### Stats

| RPC | Who | Notes |
|---|---|---|
| `stats_percentiles(mode?)` | authenticated | `{solves, best, mean, total}`, each `{rank, of}` among accounts (guests left out) with solves in that mode (all modes when omitted); `best` / `mean` null with only DNFs. Null for a guest or no solves. Counts only, never other players' numbers. Aggregates every solve on each call: cache it (or keep per-player totals) once that gets slow. |

### Premium (docs/SPEC.md § 2.8)

| RPC | Who | Notes |
|---|---|---|
| `analysis_teaser()` | authenticated | `{analyzed_solves, premium}`: counts only, never analysis values |
| `has_premium(user)` | anon, authenticated | `premium_until > now()`; used inside RLS |
| select `solve_analysis` | premium (RLS) | own, plus any solve whose row you can read (resolved opponents', challenge, daily) |
| `billing_sync(user, customer, subscription, status, period_end)` | service role | the webhook: stores the subscription, sets `premium_until` (period end + 3 days while `active` / `trialing` / `past_due`, else now) |
| `analysis_backlog(limit)` | service role | finished solves with a move log and no analysis, oldest first |

`billing` is server-only. `profiles.premium_until` is readable by everyone (Supporter badge) and
never client-writable; the leaderboard views carry `supporter`.

### Challenge links (docs/SPEC.md § 2.5)

| RPC | Who | Notes |
|---|---|---|
| `challenge_create(solve_id)` | authenticated | Code for one of my non-DNF solves whose scramble is out of play (else `scramble still in play`). Same solve again returns the same code. 30 per hour |
| `challenge_info(code)` | anyone | `challenge_id, creator_id, creator_username, creator_time_ms, puzzle, expires_at, attempts, expired, source_solve_id`; never the scramble |
| `challenge_start(code)` | authenticated (guests too) | `{participant_id, scramble, started_at}`. Refuses your own, expired, already attempted, or a scramble you've seen. Submit through `POST /api/solve/submit` |
| `challenge_results(code)` | anyone | `rank, user_id, name, is_guest, time_ms, dnf, is_creator` |

The `challenges` table isn't client-readable. Solves: the creator and anyone who finished a
challenge can read its attempts and its source solve (`solves_read_challenge`).

`daily_events` metadata (`id, day, kind, number, puzzle, starts_at, ends_at`) is public;
`scrambles` never is. Events are created by `ensure_daily_events()` from housekeeping
(today and tomorrow, 1 + 5 scrambles a day from the ranked pool).

## Route handlers

### `POST /api/solve/submit`
```ts
body: {
  participant_id: string;   // ranked: from match_start. live: own participants row for round_id
  moves: { m: string; t: number }[];
  inspection_ms: number;
} | {
  participant_id: string;
  dnf: true;                // inspection ran out / gave up: record the DNF now, not at the deadline
}
```
1. Auth; load participant via admin client; assert `user_id === me`,
   `finished_at === null`.
2. Load scramble (from match or room_round).
3. `verify(scramble, moves)` → if `!ok` → `422 { reason }`.
4. Wall-clock sanity: `now - started_at` must be ≥ `time_ms`, else flag
   `CLOCK_MISMATCH` and treat as DNF.
5. Inspection is enforced by `solve_submit`, never taken from the client:
   if `(now − started_at) − time_ms > 15000 + 5000` the solve becomes DNF
   with flag `INSPECTION`. The 5s covers network latency and cold starts.
   The client's `inspection_ms` is stored for display only.
6. `rpc solve_submit(...)` with computed values.
7. For a room round: broadcast `player_finished`; if round resolved,
   broadcast `round_result` (both logs) and, if the format is complete,
   `match_result`.
8. Client side: before the first request, store `{participant_id, moves,
   inspection_ms}` in `localStorage`; retry with backoff until a 2xx or a
   `409 already submitted`, then delete it. Check for leftovers on page load.
   This only rescues short blips: a submit that arrives more than ~5s after
   the solve ended counts as extra inspection and becomes DNF (step 5).
   Daily: on the 5th Daily Comp attempt, flag `DAILY_OUTLIER` if the average beats the
   player's best previous Daily Comp average by more than 15%.
9. Response:
```ts
{
  solve: { time_ms, qtm, tps, dnf },
  match?: { status, opponent_finished: boolean, result?: 'win'|'loss'|'draw',
            opponent_time_ms?: number, rating_before?, rating_after?,
            // ghost match, once you've submitted: the instant, unrated comparison
            ghost?: { username, rating, time_ms, result: 'win'|'loss'|'draw' } },
  daily?: { kind, number, rank, total, attempts }   // daily attempt: your place so far
}
```
The ghost's solve itself (for the replay) is readable through RLS
(`solves_read_ghost`) by the match's `player_a` once they've finished.
`my_matches` also returns `ghost_solve_id`, `ghost_rating`, `resolved_vs_ghost`.

### `GET /api/solo/scramble`
Signed in only. Returns `{ scramble, token }`: a random-state scramble from
cubing.js (server-side) and an HMAC token binding it to the user and issue
time (`src/lib/solo/token.ts`, keyed from the service role key, 24h expiry).

### `POST /api/solo/submit`  `{ scramble, token, moves, inspection_ms }`
Signed in only. Rejects tokens this server didn't issue to this user (`400`)
and scrambles the user already submitted (`409`), runs `verify()` (`422` on
failure, or if the solve took longer than the time since the scramble was
issued), then `rpc solo_submit(user_id, scramble, ...)` with the service role.
Anonymous solo solves (random-move scrambles) stay in the browser.
Response: `{ solve: { id, time_ms, qtm, tps } }` (the id lets Solo offer a challenge link).

### Auth routes
`/login` signs in with email + password (`signInWithPassword`), registers with
`signUp` (username in `options.data`), and offers Google (shown only when the
provider is enabled per `/auth/v1/settings`). RPC
`username_available(p_username)` (anon OK) backs the live username check.
Google sign-in uses our own button when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set: it
sends the browser to Google's sign-in page (OpenID Connect, `response_type=id_token`,
`prompt=select_account`) with the redirect URI `<origin>/auth/google`, so Google's
account chooser names our domain rather than the Supabase project's. A per-tab state
and nonce live in `sessionStorage` (`src/lib/googleIdentity.ts`); Google gets the
SHA-256 of the nonce, Supabase the raw one. No client secret is involved. Without the
client ID it falls back to `signInWithOAuth` (Supabase's hosted redirect flow).
The OAuth client's Authorized redirect URIs in Google Cloud must list
`<origin>/auth/google` for every origin that shows the button (production, www,
`virtualcubeleague.vercel.app`, `http://localhost:3100`).
- `/auth/google` (page): reads the ID token from the URL fragment, checks the
  state, calls `signInWithIdToken`, then goes to `/auth/signed-in`; anything off
  goes to `/login?error=google`.
- `GET /auth/signed-in?next=…`: after a browser-side sign-in (Google); sends
  accounts without a username to onboarding.
- `GET /auth/callback?code=…&next=…`: PKCE landing for the Google redirect fallback.
- Emailed links (sign-up confirmation, password reset) go to `/auth/confirm`.
  With Supabase's default templates they carry a PKCE `?code=` (works in the
  browser that asked; elsewhere the page says the email is confirmed and asks
  to sign in). With custom SMTP, the templates (Authentication → Emails) should
  carry a token hash instead so links work on any device:
  - Confirm signup: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email`
  - Reset password: `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery`
  (`RedirectTo` is `<origin>/auth/confirm?next=…`, set in `src/lib/emailLinks.ts`.)
- `GET /auth/confirm?token_hash=…&type=magiclink&next=…`: token-hash sign-in
  (works across devices; e2e tests use it with admin-generated links).
- `POST /auth/signout`.
- `/reset-password`: set a new password after a reset link (needs the session it created).
- `POST /api/account/delete { confirm }`: `confirm` must equal the username (or
  email if none). First cancels an active Premium subscription in Stripe (502, and
  nothing deleted, if that fails). Then calls `delete_account(p_user)` (service role): one transaction
  that cancels unfinished matches, credits finished ranked matches / resolved
  live rounds to the placeholder profile `00000000-…`, deletes the rest and the
  `auth.users` row (billing, trainer data and the analysis of deleted solves go with
  it; the analysis of credited ranked solves stays with the placeholder). Then signs the
  browser out.
- Guest upgrade: `/login` with an anonymous session runs
  `auth.updateUser({ email, password, data: { username, age_13_plus } })` instead of
  `signUp`; `claimPendingUsername` applies the username after confirmation.
Both sign-in routes send users without a username to `/onboarding`. `next` is
restricted to same-site paths (`src/lib/redirect.ts`).

### `POST /api/room/start`  `{ code }`
Asserts caller is a room member → `rpc room_start_round` → broadcast
`round_start { round_id, round_no, starts_at }` to `room:{code}`.
Returns `{ round_id, round_no, starts_at }`. The scramble is never sent
here: at `starts_at` each client fetches it with `rpc room_round_scramble`,
so nobody can read it during the 3s countdown.

### `POST /api/room/forfeit`  `{ code, round_no, user_id }`
Caller reports the *other* player disconnected (their Presence left 30s ago).
The server can't read Presence, so it checks heartbeats instead: it records a
DNF (flag `FORFEIT`) via `solve_submit` only if the round started over 30s ago,
the target's `room_players.last_seen_at` is over 30s old, and they haven't
finished; then broadcasts like a submit. Otherwise `409`.

### `POST /api/room/rematch`  `{ code }`
Finished matches only. `rpc room_rematch` creates a room with the same players
and format, idempotently (`rooms.rematch_code`): both players clicking land in
one room. Broadcasts `rematch { new_code }`.

### `GET /api/time`
Returns `{ now: number }` (server ms). Client calls it on room join to
compute `serverTimeOffset` (use the midpoint of request/response).

### `POST /api/admin/scrambles/refill`  `{ count?: 1–500, below?: number }`
Tops up the ranked scramble pool with cubing.js random-state scrambles, only
while fewer than `below` (default 500) are unused. Callers: an admin session
(`profiles.is_admin`) or `Authorization: Bearer <service role key>` (cron).
CLI equivalent: `pnpm scrambles:refill [target]`.

### `POST /api/billing/checkout`  `{ plan: "monthly" | "yearly" }`
Accounts only (403 for guests), 409 while premium, 503 where Stripe isn't configured. Creates
the player's Stripe customer on first use (`billing.stripe_customer_id`) and a Checkout
Session (subscription; `client_reference_id` and `subscription_data.metadata.user_id` = the
player). Returns `{ url }`.

### `POST /api/billing/portal`
`{ url }` of a Customer Portal session (cancel at period end, switch plan, card, invoices) for
a player with a Stripe customer; 404 otherwise.

### `POST /api/stripe/webhook`
Stripe only: the `stripe-signature` header is verified against `STRIPE_WEBHOOK_SECRET` (400
if it fails). For `checkout.session.completed`, `customer.subscription.*`, `invoice.paid` and
`invoice.payment_failed` it fetches the subscription from Stripe and calls `billing_sync`, so
late or out-of-order events can't leave premium wrong. Other events: `{ ignored }`.

### `POST /api/admin/analysis/backfill`  `{ limit?: 1–2000 }`
Admins, or the service role key as a Bearer token. Analyzes up to `limit` solves from
`analysis_backlog`; returns `{ analyzed, cfop, more }` (call again while `more`;
`scripts/backfill-analysis.mjs`). Submits analyze every finished solve themselves; this
catches older solves and failed inserts.

### `POST /api/trainer/alg`  `{ set, case_id, alg }`
Signed in (guests too). Saves the player's own algorithm for an F2L / OLL / PLL case only if
`algSolvesCase` (engine) says it solves the case after some AUF; `""` clears it. 422 otherwise.

### Trainer tables (client writes)
`trainer_attempts`: players insert their own rows (RLS `user_id = auth.uid()`; time 0-600000 ms,
known sets only) and read their own; `trainer_case_stats` view aggregates them.
`trainer_case_prefs`: players insert / update only `status` on their own rows; `alg` is written
by the route above with the service role.

### `POST /api/admin/daily/removal`  `{ event_id, user_id, remove: boolean, reason? }`
Admins only. Takes a result off a daily leaderboard (and out of streaks), or restores it.
The solves stay.

### `POST /api/admin/solves/review`  `{ solve_id, verdict: "approved" | "removed" | null }`
Admins only. Calls `admin_review_solve` (service role). `approved`: the flagged solve counts as
clean (Fastest leaderboard, ghost pool). `removed`: off the leaderboards and the player's best
single, never a ghost. `null` clears the verdict. Match results and rating changes stay.
Verdicts live in `solve_reviews` (no client access).

### `/admin` data
Flagged solves are read with the service-role client in a server component;
`solves.flags` is not readable with a user session.

## Realtime channel `room:{code}`

Config: `{ private: true, broadcast: { self: false, ack: true }, presence: { key: user_id } }`.

**The channel is private.** Policies on `realtime.messages` (in
`supabase/schema.sql`) let only room members receive broadcasts and presence,
and let members insert only presence. There is no broadcast insert policy, so
clients can't send `round_start`, `round_result`, etc. The server sends with
the service role (bypasses RLS) and must target the private channel
(`private: true` in the REST broadcast message). Turn off **Allow public
access** in the project's Realtime settings; otherwise a client could open a
public channel with the same name.

Presence state: `{ user_id, username, ready, connected_at }`.

Broadcast events (server → clients unless noted):

| Event | Payload |
|---|---|
| `round_start` | `{ round_id, round_no, starts_at }` — **no scramble**; fetch it at `starts_at` |
| `player_finished` | `{ round_no, user_id }` — **no time** |
| `round_result` | `{ round_no, scramble, results: [{ user_id, time_ms, dnf, qtm, moves }], winner }` |
| `match_result` | `{ rounds, wins: Record<user_id, number>, averages: Record<user_id, ms \| "DNF" \| null> \| null, winner }` (`src/lib/live/scoring.ts`) |
| `rematch` | `{ new_code }` |

Clients never send broadcasts (enforced by the policies above). Ready state
goes through RPC + Presence.

## Scramble generation

Random-state 3x3 scrambles come from `cubing/scramble`, server-side only
(`src/lib/scramble/generate.ts`; `serverExternalPackages` in next.config).
The original plan was a Supabase Edge Function; it was replaced by the tested
Next.js refill route above, triggered by the `vcl-scramble-refill` `pg_cron` job
(`pg_net`, every 5 minutes). cubing.js starts a worker, which is unverified on the
Edge runtime.
