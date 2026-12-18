# VCL Product Spec

## 1. Overview

VirtualCubeLeague is a web game where players solve a virtual 3x3 cube using
the keyboard and race others. The reference experiences are:

- **cstimer's virtual cube** for the solving feel and keymap.
- **playqueensgame's ranked mode** for the async 1v1 + Elo loop: you get
  matched by rating, both players solve the same puzzle on their own time, and
  the result resolves when both are done.

Puzzle: 3x3 only at launch. The data model must allow adding 2x2, 4x4, etc.
later (`puzzle` column everywhere a scramble appears).

## 2. Modes

### 2.1 Solo
- Unlimited scrambles, no account required.
- Shows time, move count, TPS, and session stats (ao5, ao12, best).
- Solves are saved to the account if signed in (for personal history).
- Never affects rating.

### 2.2 Async Ranked (the core mode)
- Requires account.
- Player clicks **Ranked**. Server either:
  a. **Joins an open match**: finds a match created by another player with a
     rating near theirs where that player has already solved (or is solving),
     or
  b. **Creates a ghost match** when nobody near their rating has an open
     match: it reuses the scramble of a recently resolved match that has a
     clean, rated solve by a player near their rating (the **ghost**; see
     "Ghost matches" below), or
  c. **Creates a new match** with a fresh scramble; this player becomes
     `player_a`. The match stays open until another player claims it.
- Both players get **the same scramble**. No scramble luck.
- Player sees the scramble only when they press **Start**. Pressing Start is a
  commitment: a `participant` row is written with `started_at`. If they
  navigate away, refresh, or never submit, the server marks it **DNF** at
  `started_at + 10 min`. Start works once per player per match; a refresh or
  second tab can't reveal the scramble again.
- **Giving up:** in every mode, a **DNF** button beside the timer (during
  inspection and the solve) ends the attempt as a DNF straight away, submitted
  like any other result.
- A finished solve is kept in `localStorage` until the server acknowledges
  it, and the client retries the submit, so a network blip after solving
  doesn't lose the solve. (Only blips of a few seconds: a late submit
  counts as extra inspection, see § 4.)
- A match is only offered to other players **after its creator presses
  Start**. If the creator doesn't start within 10 min, the match is
  **cancelled** (they never saw the scramble).
- **A creator's DNF stays in the pool.** If the creator started and then
  abandoned or timed out, the match is still claimable. The claimer can't
  tell, solves normally, and sees the result afterwards (their solve beats
  the DNF). Abandoning costs rating, so quitting a bad scramble isn't free.
- If a claimer doesn't press Start within 10 min, the claim is released and
  the match goes back to the pool.
- Flow for a player: Start → 15s inspection (can be ended early by the first turn)
  → solve → results.
- After submitting, the player sees one of:
  - "Opponent is still solving / hasn't played yet" → **Play another** button.
    They can queue immediately; pending matches resolve in the background.
  - "Opponent finished: X.XX" plus the result and rating change.
- Pending results appear in a **Recent matches** list and as a toast when
  they resolve while the player is on the site.
- Format: **single solve**.
- Win: lower time. **DNF loses** to any completed solve. Both DNF = draw.
  Times within 0.01s = draw.
- Rating: Glicko-2, displayed as an integer "Rating". New players are
  "Provisional" until RD < 110 (roughly 10–15 matches).
- A player can never be matched against themselves, against the same
  opponent twice in a row, or against a scramble they have already seen.
- If an open match is not claimed within 24h, it resolves as a **bye**
  (no rating change, counts as a completed solo solve). Exception: if the
  creator DNF'd, they still take a loss, scored against a same-rated
  provisional opponent, so abandoning is never free. A match with a ghost
  never becomes a bye while its ghost exists (below).

#### Ghost matches
So a player always gets a match, even when nobody near their rating is
online.
- Order of preference: a real open match near your rating (always first),
  then a ghost, then a fresh scramble.
- Ghost eligibility: a non-DNF, unflagged solve in a match resolved in the
  last 90 days, by a player whose rating then was within ±200 of yours; never
  your own or your last opponent's, never the deleted-player placeholder,
  never a scramble you've seen, and at most one live match per scramble.
- Nothing about the ghost shows before you submit. After submitting you see
  an **instant, unrated** result ("Against carl's ghost (1488): you won by
  1.21s.") and a replay against the ghost.
- The match **stays open**. If a real player claims it, the normal two-sided
  rated result applies and the ghost is ignored.
- If nobody claims it within 24h, it resolves **rated, one-sided, against the
  ghost**: your rating moves (against the ghost player's rating at the time of
  their solve); theirs never changes. A DNF loses to the ghost. If the ghost's
  solve has since been deleted, the match is a normal bye.
- Known risk: someone could share a resolved scramble with a friend who later
  gets it as a ghost. Mitigated by verification, flags and review; revisit if
  it shows up in flagged solves.

### 2.3 Live Private Match
- Any signed-in player creates a room and gets a link
  `/r/{code}` (6 characters from a 31-character alphabet with no 0/O/1/I/L).
- Guest accounts (anonymous auth) can join rooms but can't create rooms or
  play ranked.
- Guests can join with an account or as a guest (anonymous Supabase auth).
- Lobby shows both players and a **Ready** toggle. Host picks the format:
  **Single**, **Best of 3** (first to 2 round wins; max 3 rounds), **Ao5**
  (default Single). New players can join only while the room is in the lobby.
- When both are ready: 3-2-1 countdown → scramble revealed to both at the same
  instant → 15s inspection → solve.
- **Inspection is synchronized; solves are not.** Both players' 15s
  inspection starts at the same server-synced instant (`starts_at`). Each
  player's timer starts independently on their own first move, so one may
  begin at 2s and the other at 12s. The winner is decided by solve time
  (first move → solved), never by wall-clock finish order.
- **During the race, each player sees only their own cube.** The opponent
  panel shows only `Solving…` or `Finished` (no time, no moves).
- When both are done: results screen with both times, winner, and a
  **side-by-side replay** of both solves (from move logs) playable at 0.5x/1x/2x.
- **Rematch** button (same players, new scramble, same format).
- **Unrated.** Never touches rating.
- Disconnect: 30s grace to reconnect, then that solve is DNF.
- Room expires after 2h idle. Max 2 players at launch; data model allows more.

### 2.4 Daily Scramble and Daily Comp
Everyone in the world gets the same scrambles each **day, midnight to midnight
California time** (`America/Los_Angeles`, so 08:00 UTC in winter and 07:00 UTC in
summer; `daily_zone()` in the schema, `src/lib/daily/day.ts` in the app). The UI
shows a countdown in local time. Both are **unrated**.
- **Daily Scramble:** one scramble, one attempt, **no account needed** (a guest
  session is created when you press Start, not on page view). Guests appear on the
  leaderboard as "Guest" plus a stable 4-digit number, and keep their results if they
  register (guests upgrade in place).
- **Daily Comp:** five scrambles, played in order any time during the day, **account
  required**. Ranked by WCA Ao5 (drop best and worst, mean of the middle 3; 2+ DNFs is
  a DNF average): complete averages first, then DNF averages, then incomplete; ties by
  best single.
- Start reveals one scramble and is a commitment, like ranked. An attempt left
  unfinished (refresh, closed tab) is a DNF when you start the next one, or at its
  deadline (10 minutes, or the end of the day).
- **Visibility:** rank, average and best are public all day, even logged out. Other
  players' individual times and replays unlock once you've finished all your
  attempts, and for everyone once the day is over.
- **Result:** the times WCA-style (best and worst in parentheses), average, rank,
  percentile ("Top N%", rounded up so it never overclaims) and plain-text share text.
  Daily Comp share text marks each time 🟩 faster than your ao12 before today, 🟨 within
  10% of it, 🟧 slower, 🟥 DNF, ⬜ no ao12 yet.
- **Streaks:** consecutive Daily days with a completed (not removed) event of each kind,
  on profiles.
- **Archive:** past days at `/daily/[kind]/[number]`, each player's attempts with replays.
- **Anti-cheat:** same verification and inspection enforcement as ranked, plus a
  `DAILY_OUTLIER` flag when a Daily Comp average beats the player's best previous Daily
  Comp average by more than 15% (no previous average: no flag). `/admin` lists the day's
  top 20 with flags; an admin can remove a result from the leaderboard (and restore it).
- Daily solves count toward a player's best single.

### 2.5 Sharing and challenge links
- **Share pages** with link-preview images (1200×630): ranked results
  (`/share/[match]/[username]`) and Daily results (`/share/daily/[kind]/[number]/[user]`,
  by username, or user id for guests). **Only the sharer is named**: a ranked opponent
  appears as a rating, other Daily players only as the field size. No scramble diagram:
  it would publish a scramble that may still be in play (today's Daily) or ghost material
  (ranked).
- **Share button:** the system share sheet on phones; on desktop, copy the link and
  download the preview image.
- **Challenge links** (`/c/[code]`, 8 characters, room-code alphabet): "beat my time on
  this scramble", from a finished, non-DNF solve whose scramble can no longer affect a
  competition: solo, resolved ranked, resolved live rounds, past days' Daily solves,
  other challenges. Never an open match or today's Daily. Offered on match results, after
  a saved Solo solve, on your past Daily attempts and after taking a challenge.
- The landing page works logged out (creator, target time, attempts so far); Start
  creates a guest session. One attempt per person; not your own; not a scramble you've
  already seen. Expires after 30 days. **Unrated**, and challenge solves don't count
  toward best single. Same verification and inspection enforcement as ranked.
- After your attempt: the results (creator's target included; guests as "Guest NNNN") and
  a side-by-side replay against the creator. The creator sees every attempt.
- A scramble shared through a challenge is public, so it's never used for a ghost match.
- The Ranked page's live-room button is **Play a friend**; "Challenge a friend" always
  means a challenge link.

### 2.6 Stats (free)
Every player's own solves (all modes, filterable by mode), computed in the browser in a Web
Worker. Signed-in players and guests with solves; logged out sees a sign-in prompt.
- **Averages, WCA definitions:** aoN drops ~5% from each end (at least 1: ao5/ao12 drop 1,
  ao50 3, ao100 5, ao1000 50) and means the rest; more DNFs than the trimmed count is a DNF.
  moN (mo3) is a plain mean; any DNF is a DNF.
- `/stats`: solves (and DNFs), fastest solve, mean and time solving, each with where you
  stand among all accounts with solves in that mode ("Top 12% · #3 of 25"; guests left out,
  hidden when you're the only one; `stats_percentiles`); personal bests (best and when) for
  single, mo3, ao5, ao12, ao50, ao100, ao1000; the trend of rolling ao5 / ao12 / ao100 over
  solve number; PB history (every new best single, ao5, ao12, ao100).
- `/stats/history`: every solve, filter by mode, date range and DNFs, sort by date or time,
  100 per page, CSV export (date, mode, time, DNF, moves, TPS, scramble, id).
- `/stats/solve/[id]`: one solve with its replay (RLS decides who may see it), and
  "Challenge a friend" for your own non-DNF solves.
- `/stats/ranked`: rating, peak, record, win rate, current and best streak; win rate by the
  opponent's rating relative to yours (5 bands, draws count half); how your time compared
  with your opponent's in matches you both finished (1-second buckets; DNFs counted apart).
  Ghost results count, against the ghost's rating and time.
- **Premium** (§ 2.8), on `/stats/solve/[id]`:
  - **CFOP breakdown:** the cross color, the OLL and PLL cases (with a Drill link), a stacked
    bar of cross / F2L / OLL / PLL, and per stage (inspection, cross, pairs 1–4, OLL, PLL)
    time, moves (QTM), TPS and recognition pause (previous stage done → first move). Stage
    times include the pause; a stage with no moves shows "skip". A solve that isn't CFOP
    (`method = 'other'`) says so and shows totals only.
  - **Move log:** every move with its time, grouped by stage when CFOP was found; moves after a
    pause over 300ms highlighted with the gap, the longest pause per stage called out; TPS over
    the solve (QTM in the last second) with stage boundaries; click a move or the chart to seek
    the replay there; "Copy reconstruction" (scramble, one line per stage with `// cross`,
    `// pair 1`, … comments and stage times, then time, QTM and TPS).
  - Shown for any solve whose page you can open (own, resolved opponents', ghosts, Dailies,
    challenges). Solo (after a saved solve) and resolved match results link there.
- **Premium** on `/stats`: stage splits for the solves the mode filter shows: average cross /
  F2L / OLL / PLL over the last 12, last 100 and all CFOP solves (a window needs that many
  solves), the five slowest OLL and PLL cases seen at least 3 times (with Drill links), and the
  average recognition pause before each stage after the cross (over solves where that stage
  had moves).
- **Free players** get locked cards instead ("See your splits", "Move log", "Stage splits") with
  the count of their analyzed solves and a link to `/premium`. The replay stays free.

### 2.7 Trainer
Practice one part of the solve. **Trainer solves never touch rating and never count as solo
solves or in Stats.** Works logged out (nothing saved); signed-in players (guests too) save
attempts, learning status and their own algorithms.
- **Sets:** Cross (full scramble, solve the cross), F2L (41, front-right slot from cross + three
  slots), OLL (57), PLL (21). Cases are shown and drilled the usual CFOP way: white cross on
  the bottom, yellow on top, green in front. Diagrams are drawn from the engine (top view for
  OLL/PLL, OLL showing only what faces up; three faces for F2L with the last-layer pieces gray).
- **Drill:** the chosen cases in random order, no repeats until the pool is used up; each from
  a random U turn + setup + random U turn (F2L also a random y turn, so the pair shows up in any
  slot). The timer starts on the first turn, no inspection by default (15s toggle). Done when
  the case is solved (checked by colors, so turning the cube is fine). Then time, moves (QTM)
  and the algorithm (your own if you've saved one); auto-advance or Space. Esc puts the same
  case back as it started (nothing recorded), during a case or after one to retry it. "Show
  alg" while solving is a toggle. On the case grid you pick cases one by one or Select all
  (what the filter shows); with none picked, the drill uses every case shown.
- **Per case:** attempts, best, average of the last 12, learning status (not started / learning
  / learned; filter by it), and your own algorithm, which the server only saves if it solves the
  case. Tiles are tinted by your average time (one hue, fast to slow; the numbers are shown too).
- **Cross trainer:** white on the bottom, or color neutral (any cross; shows which color was
  best). Your moves (half-turn metric, keyboard quarter turns merged) against the optimal cross
  from the engine, and the optimal solution. Inspection on by default.
- **Premium** (§ 2.8; the pages decide on the server, free players get a link to `/premium`):
  - **Smart mode** in drills: each next case is picked at random, weighted
    `1 + z(avg) + 2·fail rate + (learning ? 1 : 0)`, clamped to [0.25, 4]. `avg` is the
    average of the last 12 successful attempts and `z` compares it with the other drilled
    cases (untried: 0); the fail rate is over the last 12 attempts; the bonus is for cases
    marked "learning". Attempts in the session count at once, and the case just drilled never
    comes straight back (unless it's the only one).
  - **History:** a sparkline of your last 20 times on each tile, and in the case panel a chart
    of every attempt with ao5 / ao12 (each once there are enough attempts).
  - **Seen in your real solves** (OLL / PLL): "Seen in N of your real solves, avg X.XX" from
    `solve_analysis` (the average over the most recent 1000).

### 2.8 Premium
An optional subscription: **$2.99/month or $19.99/year** (Stripe Checkout; prices live in
Stripe by lookup key, `pnpm stripe:setup`). **Nothing that affects competition is ever
premium** (rating, matchmaking, inspection, solve rules), and a player's own solves, times,
stats and replays stay free.
- Premium gates *analysis*, server-side: `solve_analysis` is readable only while
  `has_premium()` (RLS), never sent to free clients. Every finished solve is analyzed on
  submit (`src/engine/analysis.ts`), free or premium, so upgrading unlocks the whole history.
  Free players get counts only (`analysis_teaser`).
- Today: the **Supporter badge** (profile, leaderboards, match results), the **CFOP
  breakdown**, **Move log** and **stage splits** (§ 2.6), and in the trainer **smart mode**,
  **case history** and **seen in your real solves** (§ 2.7).
- The Move log view needs only the move log, which the replay already has; pages render it
  only when the server says the viewer has Premium (`analysis_teaser().premium`). Stage
  grouping in it comes from `solve_analysis`, so it's gated by RLS like the breakdown.
- `profiles.premium_until` = end of the paid period + 3 days' grace, set only by the Stripe
  webhook (`billing_sync`). Cancelling keeps Premium until the period ends; a canceled,
  unpaid or never-paid subscription ends it. Accounts only (not guests); deleting an
  account cancels its subscription in Stripe first.
- Switched on only where `STRIPE_SECRET_KEY` is set (sandbox keys locally and on previews;
  live keys in production once payments launch). Without it `/premium` says "coming soon".
- `/premium`: plans, Subscribe (Checkout) or Manage subscription (Customer Portal), what you
  get, FAQ, and "18+ or a parent's permission" before paying.

## 3. Solving rules (all modes)

- Inspection: 15s WCA-style. Timer starts on the first turn. Whole-cube
  rotations (x/y/z) during inspection are free and don't start the timer;
  any other move ends inspection early and starts the timer. If inspection
  exceeds 15s with no move, the solve is **DNF** (strict; no +2 at launch).
- Timer stops automatically when the cube reaches the solved state (any
  orientation). No manual stop.
- Solve time = timestamp of last move − timestamp of first turn (inspection
  rotations don't count).
- Move count metric: QTM (quarter turns; a double turn counts 2, a slice
  counts 2; see `docs/CUBE_ENGINE.md` § 2). TPS = QTM /
  time. Display HTM too in stats if cheap.
- Keymap: cstimer default (see `docs/CUBE_ENGINE.md`). Rebindable in settings
  (stored per user). Defaults must match cstimer exactly.
- Every move is logged with a high-resolution timestamp (`event.timeStamp`,
  the same clock as `performance.now()`, as ms since the first move). The move log is the record of the solve.

## 4. Anti-cheat

The async format makes cheating easy if unchecked. Minimum at launch:

1. **Server replay verification**: server applies the submitted move log to
   the scramble; if the result isn't solved, reject.
2. **Server-computed time** from log timestamps; client-reported time is
   ignored.
3. **Flags** (stored, not auto-banning at launch):
   - QTM < 40 on a random-state scramble (computer solver). Solver output for
     our scrambles measures 27–35 QTM; human solves are rarely under ~45.
   - Peak sustained TPS > 15 over any 2s window.
   - Timestamp variance too low (macro): std-dev of inter-move intervals
     < 8ms over ≥20 moves.
   - Reveal-to-first-move gap > 15s (inspection violation) → DNF. Measured
     by the server, not the client: `(submitted_at − started_at) − log
     duration` must be ≤ 15s + 5s slack, enforced in `solve_submit`.
   - Submission wall-clock duration mismatch: `submitted_at − started_at`
     must be ≥ log duration.
4. Flagged solves still count but are visible in an admin view, where an
   admin can **approve** one (it then counts as clean: Fastest leaderboard,
   ghost pool) or **remove** it (off the leaderboards and the player's best
   single, never a ghost), and undo either. Match results and rating changes
   stay as they were. Ban tooling later.
5. Scrambles are random-state (not random-move), generated server-side.

## 5. Accounts & profiles

- Supabase Auth: **email + password** (register: username, email ×2,
  password ×2; email confirmation required; "Forgot password?" reset) and
  **Continue with Google** (new Google accounts pick a username next).
  Anonymous auth for live-match guests; a guest can **upgrade in place** from
  the Register form (same account id, so their history carries over; the
  username is applied once the email is confirmed). **Delete account** in
  Settings: finished ranked matches stay in opponents' histories credited to a
  "deleted player" placeholder; everything else, including the login, is
  deleted. The username chosen at registration
  travels in sign-up metadata and the new-user trigger saves it; if it was
  taken meanwhile, the account is created without one and `/onboarding` asks.
- **Accounts are for 13 and older:** the Register form (also the guest upgrade) and the
  username step for new Google accounts have an "I am 13 or older" box; the confirmation is
  kept in the user metadata (`age_13_plus`). Younger players can play Solo, the trainer and
  the Daily Scramble as guests (no email or name stored).
- Username: 3–20 chars, unique, case-insensitive.
- Profile page: rating, RD (shown as "±"), record (W/L/D), best single, avg
  TPS, last 20 matches, rating graph.
- Leaderboards: Rating and Weekly list rated players whose RD *grown for
  inactivity* (`effective_rd`) is below `leaderboard_rd_cutoff()`. **For now
  the cutoff is 351, so everyone who has played ranked is listed**, provisional
  included. Once there are many matches it goes back to 110 (non-provisional
  only), and a player who stops playing then drops off after a few days.
  - **All-time:** top 100 by rating (`leaderboard_all_time` view).
  - **Weekly:** top 100 by rating *gained* in the last 7 days, minimum 5
    ranked matches (`leaderboard_weekly` view).
  - **Fastest:** top 100 best singles from ranked solves that verified and
    carry no anti-cheat flags; provisional players included
    (`leaderboard_fastest` view).

## 6. Pages

| Route | Purpose |
|---|---|
| `/` | Landing + quick Solo demo cube |
| `/solo` | Solo mode |
| `/ranked` | Queue button, pending matches, recent results |
| `/ranked/m/[id]` | A single match: start → solve → result → replay |
| `/daily` | Today's Daily Scramble and Daily Comp, countdown, past days |
| `/daily/[kind]` | Play today's event (`scramble` or `comp`), result, leaderboard |
| `/daily/[kind]/[number]` | A past day's leaderboard |
| `/daily/[kind]/[number]/[user]` | One player's attempts with replays |
| `/c/[code]` | Challenge link: target time, one attempt, results, replay |
| `/stats`, `/stats/history`, `/stats/solve/[id]`, `/stats/ranked` | The player's own stats (§ 2.6) |
| `/trainer`, `/trainer/[set]`, `/trainer/[set]/drill`, `/trainer/cross` | Trainer (§ 2.7) |
| `/weekly` | Weekly Comp + Live Final: "Coming soon", with Notify me (`profiles.settings.notify_weekly`, accounts only) |
| `/share/[match]/[username]`, `/share/daily/[kind]/[number]/[user]` | Public result pages with preview images |
| `/r/[code]` | Live room: lobby → race → results |
| `/u/[username]` | Profile |
| `/leaderboard` | Leaderboard: Rating by default, `?tab=weekly`, `?tab=fastest`; places 1–3 get gold, silver and bronze crowns |
| `/settings` | Keymap, cube colors, animation speed |
| `/premium` | Premium plans, subscribe / manage |
| `/admin` | Flagged solves (role-gated) |

## 7. Non-goals for v1

- Mobile touch solving (desktop keyboard only; mobile shows profile/results).
- Other puzzles, OH/BLD, Ao5 ranked, friends list, chat. (Tournaments beyond the
  Daily Comp: the Weekly Comp is "Coming soon".)
- Spectating.

## 8. Open questions (decide before Phase 5)

- Show opponent's finish *time* mid-race in live mode, or only "Finished"?
  Current decision: **only "Finished"**.
- Rating decay for inactive players? Default: no decay, RD grows over time
  per Glicko-2 (c constant), which has a similar effect.
