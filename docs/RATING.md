# Rating System — Glicko-2

Displayed as "Rating" (players will call it Elo; that's fine). Implemented in
Postgres (`supabase/schema.sql`): `glicko2_update()` does the math and
`resolve_match_if_ready()` applies it to both players. A reference
TypeScript implementation in `src/lib/glicko2.ts` is used only by tests to
cross-check the SQL against known vectors.

## Parameters

| Param | Value |
|---|---|
| Initial rating | 1500 |
| Initial RD | 350 |
| Initial volatility σ | 0.06 |
| System constant τ | 0.5 |
| Scale | 173.7178 (Glicko-2 → Glicko-1 display) |
| Rating period | **one match** (update immediately after each resolved match) |
| RD floor | 30 |
| RD cap | 350 |
| Provisional | RD ≥ 110 |

Per-match updates (rating period = 1 game) are a simplification the Glicko-2
paper allows; it's what Lichess effectively does for casual-paced play.

## Inactivity

RD increases with time since last match so returning players move faster:
when a player's rating is next used, first apply
`RD = min(350, sqrt(RD² + c² · days_idle))` with `c = 34.6` (≈ RD returns to
350 after ~100 idle days from 50). Applied by `effective_rd()` (inside
`resolve_match_if_ready()`) using `profiles.rating_updated_at`.

## Match outcome score `s`

- win 1, loss 0, draw 0.5.
- DNF vs solve: solver wins. Both DNF: draw. |Δt| ≤ 10ms: draw.
- Ghost match unclaimed for 24h (`resolve_vs_ghost()`, run by `housekeeping()`
  before the bye rules): only the live player is updated, against the ghost
  player's rating before their solve (`matches.ghost_rating`) and the RD after
  it (`ghost_rd`, the closest stored value). Same scoring; a DNF is `s = 0`.
  The ghost player's rating never changes. `matches.resolved_vs_ghost = true`,
  and the one `rating_history` row carries the outcome (`winner` is null on a
  loss, so read the outcome there).
- Bye (unclaimed 24h, no ghost): no update, **unless the creator DNF'd**: then the
  creator alone is updated with `s = 0` against a virtual opponent at their
  own rating with RD 350 (done in `housekeeping()`).

## Algorithm (per player, opponent j)

Standard Glicko-2 (Glickman 2013 PDF, steps 2–8). Work in Glicko-2 scale:
`μ = (r − 1500)/173.7178`, `φ = RD/173.7178`.

1. `g(φj) = 1 / sqrt(1 + 3φj²/π²)`
2. `E = 1 / (1 + exp(−g(φj)(μ − μj)))`
3. `v = 1 / (g² · E · (1 − E))`
4. `Δ = v · g · (s − E)`
5. New volatility σ' via the Illinois iteration on
   `f(x) = (e^x (Δ² − φ² − v − e^x)) / (2(φ² + v + e^x)²) − (x − ln σ²)/τ²`,
   convergence ε = 1e-6.
6. `φ* = sqrt(φ² + σ'²)`
7. `φ' = 1 / sqrt(1/φ*² + 1/v)`
8. `μ' = μ + φ'² · g · (s − E)`
9. Back to display scale; clamp RD to [30, 350].

Compute both players' updates from the **pre-match** values (don't update A
then use A's new rating for B).

## Storage

- `profiles.rating`, `profiles.rd`, `profiles.volatility`, `profiles.rating_updated_at`
- `rating_history(user_id, match_id, rating_before, rating_after, rd_after, created_at)`

## Display

- Rating as integer. Show `±RD` rounded on profile.
- Rating change on result screen: `+14` / `−9`.
- Provisional badge while `effective_rd` ≥ 110 (RD grown for inactivity).
- Leaderboards (Rating, Weekly, `player_rank`) list rated players with
  `effective_rd < leaderboard_rd_cutoff()`. It is **351 for now** (everyone
  who has played ranked); set it back to 110 for established players only
  with a migration that replaces just that function.

## Test vectors

Use the worked example from Glickman's paper: player r=1500, RD=200,
σ=0.06 vs three opponents (1400/30 win, 1550/100 loss, 1700/300 loss) →
r'≈1464.06, RD'≈151.52, σ'≈0.05999. Since we use per-match periods, test the
single-game case numerically against `src/lib/glicko2.ts` and assert the SQL
function returns the same values to 1e-3. Also test symmetry (a win for A is
the mirrored loss for B when ratings equal) and that DNF-vs-DNF is a draw.

Verified values (SQL `glicko2_update` and an independent Python reference
agree; the Python reference reproduces the paper's example):

| Player (r/RD/σ) | Opponent (r/RD) | Result | New r | New RD |
|---|---|---|---|---|
| 1500/50/0.06 | 1500/50 | win | 1507.26 | 50.54 |
| 1500/350/0.06 | 1500/350 | win | 1662.31 | 290.32 |
| 1500/50/0.06 | 1700/50 | win | 1511.06 | 50.68 |

Use these as fixtures in `src/lib/glicko2.ts` tests.
