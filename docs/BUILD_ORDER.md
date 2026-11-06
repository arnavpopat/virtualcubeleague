# Build Order

Work phase by phase. Each phase ends with tests passing, `pnpm typecheck`
clean, and a commit. Don't start the next phase until the current one runs.
Ask before deviating from the stack or spec.

## Phase 0 — Scaffold
- `pnpm create next-app` (TS, App Router, Tailwind, src dir, eslint).
- Add vitest, playwright, `@supabase/supabase-js`, `@supabase/ssr`, `three`,
  `@types/three`, `zod`.
- `supabase init`, copy `supabase/schema.sql` into
  `supabase/migrations/20261021000000_init.sql` (keep `schema.sql` as the
  readable source; later changes go in new timestamped migrations).
- Hosted project: `supabase link`, `supabase db push`, `pnpm gen:types`.
- Run `tests/db/run.sh` (see the header of that file) and confirm every line
  is PASS.
- Scripts in `package.json` as listed in `CLAUDE.md`.
- **Done when:** `pnpm dev` shows a page, the migration is pushed to the
  hosted project, and `pnpm gen:types` produces `src/lib/database.types.ts`.

## Phase 1 — Engine (no UI)
- `src/engine/cube.ts`, `moves.ts`, `scramble.ts`, `log.ts`, `verify.ts`,
  `keymap.ts` per `docs/CUBE_ENGINE.md`.
- `tests/engine/*.test.ts`: identities, known scrambles, verification
  pass/fail cases, flag thresholds, QTM/HTM counts, keymap table.
- Generate fixtures: a Node script using `cubing` to produce 20
  `(scramble, facelets)` pairs into `tests/engine/fixtures.json`. (`cubing`
  is a devDependency only.)
- **Done when:** engine coverage 100%, all identities pass.

## Phase 2 — Renderer + Solo mode
- `src/renderer/CubeRenderer.ts` (three.js).
- `components/SolveSurface.tsx`: keyboard → engine → renderer; inspection,
  timer, auto-stop on solved; emits `MoveLog`.
- `/solo`: local scramble (client-side random-*move* scramble is acceptable
  for anonymous solo only; signed-in solo pulls from server), session stats,
  ao5/ao12, settings for animation speed.
- `/settings`: keymap rebinding UI, colors, anim duration (persist to
  `profiles` when signed in, else localStorage).
- **Done when:** the CUBE_ENGINE.md § 9 performance tests pass (20 TPS
  synthetic input, no frame > 25ms, p95 input→draw within one frame, < 18ms), you can solve
  by hand at 10+ TPS with no visible lag, and the timer stops itself when
  solved.

## Phase 3 — Auth + profiles
- Magic link via Supabase Auth; `@supabase/ssr` middleware. (Google deferred:
  add the provider in the dashboard later, no code change needed beyond a button.)
- Username claim flow on first login.
- `/u/[username]` profile page (static parts; rating graph in phase 5).
- `/api/solo/submit` with verification; solo history on profile.
- **Done when:** sign in, set username, solo solves appear in history.

## Phase 4 — Async Ranked
- Scramble pool: `POST /api/admin/scrambles/refill` + `pnpm scrambles:refill`
  (cron trigger enabled at launch; see docs/TODO.md).
- `/ranked`: Ranked button → `ranked_enqueue` → navigate to
  `/ranked/m/[id]`.
- Match page states: `pre-start` (Start button, warns about commitment) →
  `inspecting` → `solving` → `submitted` (opponent status) → `resolved`
  (result + rating delta + replay).
- `POST /api/solve/submit` full verification path.
- Pending matches list + polling (every 10s while on `/ranked`, 5s on a
  waiting match page). Resolution toasts site-wide poll the user's own
  `rating_history` every 15s (`ResultToasts`). Postgres Changes was the plan,
  but with Realtime public access off, every channel needs `realtime.messages`
  policies; polling is simpler and cheap at this scale. `rating_history` stays
  in the publication if we switch later.
- Housekeeping cron verified locally (`select housekeeping()`).
- Extend `tests/db/security_test.sql` (or port it to pgTAP under
  `supabase/tests/`) for anything new.
- Tests: SQL tests via `pgTAP` or a vitest suite against local Supabase for
  `ranked_enqueue` (window widening, no self-match, no repeat opponent, skip
  locked under concurrency), `resolve_match_if_ready`, Glicko numbers vs
  `src/lib/glicko2.ts`.
- **Done when:** two browsers can play a full async match and ratings move
  correctly, including DNF via timeout.

## Phase 5 — Leaderboard, rating history, replays
- `/leaderboard` page with All-time and Weekly tabs (`leaderboard_all_time`, `leaderboard_weekly` views); rating graph on profile from `rating_history`.
- `Replay.tsx`: side-by-side playback of two `MoveLog`s with rate control
  and a scrubber; used on resolved match pages.

## Phase 6 — Live private matches
- `src/lib/live/transport.ts` + Supabase Realtime implementation.
- `/r/[code]`: lobby (presence list, ready toggle, format select for host),
  countdown synced to `starts_at` with server time offset, race view with
  `OpponentStatus` (Solving…/Finished only), results + replay, rematch.
- Route handlers: `/api/room/start`, `/api/room/forfeit`,
  `/api/room/rematch`, `/api/time`.
- Private room channels (`config: { private: true }`); server broadcasts
  target the private channel. Scramble fetched with `room_round_scramble`
  at `starts_at`, never broadcast.
- Anonymous guest join; prompt to create an account afterwards. (Guest →
  account upgrade keeping the same user id is not built: guests sign up fresh.)
- Bo3 / Ao5 scoring on the client from `round_result` events; `match_result`
  from server.
- e2e (Playwright, two contexts): create room → join → ready → race →
  results → rematch; disconnect → forfeit after 30s; a non-member can't
  receive room events; a member's attempt to send a broadcast is rejected.
- **Done when:** a link sent to a friend produces a complete live race.

## Phase 7 — Anti-cheat admin + polish
- `/admin`: flagged solves with replay, admin gate on `profiles.is_admin`
  (404 for everyone else). Defaults to suspicious flags; `?all=1` adds
  TIMEOUT / FORFEIT / LATE bookkeeping flags. Flag meanings: `src/lib/flags.ts`.
- Landing page with a live demo cube (free play, lazy-loaded three.js).
- Keyboard shortcut cheat sheet overlay (`?`). The solver ignores `?` (Shift+/
  would otherwise turn d′); it opens only outside inspection/solving.
- Mobile: "desktop keyboard required" over solve surfaces on touch-only
  devices, and Start / Ready disabled; "I have a keyboard" or any keypress
  unblocks (shared store, remembered per browser).
- Share links for ranked results: `/share/[match]/[username]` + OpenGraph
  image. Shows only the sharer (username, time, result, rating change); the
  opponent appears as a rating. Default site OG image too.

## Phases 9–17 — Spec 2

Specified in `new_docs/SPEC_2.md` (folded into these docs as each phase lands).
Order agreed: 16 → 14 → 15 → 17 → 11 (free) → 9 → 12 → 10 / 11 (premium) / 13.

- **Phase 16 — Ghost matches.** Done: migration `20261027000000_ghost_matches`,
  `tests/db/ghost_test.sql`, `tests/e2e/ghost.spec.ts`.
- **Phase 14 — Daily Scramble + Daily Comp.** Done: migration `20261028000000_daily`,
  `tests/db/daily_test.sql`, `tests/e2e/daily.spec.ts`, `src/lib/daily/`, `/daily` pages.
- **Phase 15 — Share cards + challenge links.** Done: migration `20261029000000_challenges`,
  `tests/db/challenge_test.sql`, `tests/e2e/challenge.spec.ts`, `/c/[code]`,
  `/share/daily/...`. Not done: challenges from live-room rounds (the SQL allows them;
  no button yet).
- **Phase 9 — Analysis engine.** Done: `src/engine/{pieces,crossSolver,recognize,analysis}.ts`,
  `src/engine/cases/` (57 OLL, 21 PLL, 41 F2L, all machine-verified), engine still at
  100% coverage. No UI yet: Phase 10 runs `analyze` on every submitted solve; Phase 12
  (trainer) uses the cases, recognition and the cross solver.
- **Phase 12 — Trainer.** Done: migration `20261030000000_trainer`, `tests/db/trainer_test.sql`,
  `tests/e2e/trainer.spec.ts`, `src/lib/trainer/`, `/trainer` pages, `CaseDiagram`,
  `POST /api/trainer/alg`, `SolveSession.startFrom` (state + custom done check, optional
  inspection). Premium extras (after Phase 10): smart mode (`src/lib/trainer/smart.ts`), tile
  sparklines and the case history chart (`CaseHistory`, `Sparkline`), "seen in N of your real
  solves"; `tests/lib/trainerSmart.test.ts`, `tests/e2e/trainerPremium.spec.ts`. No schema change.
- **Phase 11 (free part) — Stats.** Done: `/stats`, `/stats/history` (+ CSV), `/stats/solve/[id]`,
  `/stats/ranked`; `src/lib/stats/` (WCA averages in a Web Worker, ranked bands/margins),
  `TrendChart`. No schema change.
- **Phase 11 (premium part) — CFOP breakdown, Move log, stage splits.** Done: `CfopBreakdown`,
  `MoveLog` + `TpsChart` (Replay gained a `seek` handle), `StageBar`, `PremiumLocked`;
  `src/lib/analysis/{moveLog,aggregate,labels,useMyAnalysis}.ts`; `/stats` stage splits
  (`StageSplits`); links from Solo and match results to the solve page; `tests/lib/{moveLog,
  analysisAggregate}.test.ts`, `tests/e2e/analysis.spec.ts`. No schema change: RLS on
  `solve_analysis` already gates the data.
- **Phase 10 — Premium + payments.** Done: migration `20261101000000_premium`
  (`profiles.premium_until`, `billing`, `solve_analysis`, `has_premium`, `billing_sync`,
  `analysis_teaser`, `analysis_backlog`, Supporter flag on the leaderboard views,
  `delete_account` keeps ranked analysis with the placeholder), `tests/db/premium_test.sql`,
  `tests/e2e/premium.spec.ts` (Stripe sandbox), `src/lib/billing/`, `/premium`,
  `/api/billing/{checkout,portal}`, `/api/stripe/webhook`, analysis on every submit plus
  `/api/admin/analysis/backfill`, `SupporterBadge`, age confirmation, privacy/terms updates.
  Premium stays off in production until live keys are set (`docs/TODO.md`).
- **Phase 17 — Weekly "Coming soon".** Done: `/weekly` with Notify me
  (`profiles.settings.notify_weekly`; `/admin` shows how many want it), linked from
  `/daily`. Settings writers now merge into `profiles.settings` (`patchProfileSettings`)
  instead of replacing it. The Weekly Comp itself is in `new_docs/SPEC_2.md` § 13.

## Phase 8 — Launch

Done differently than planned: the existing Supabase project stayed as
production (real players) and a new project became dev/test (see CLAUDE.md).
Still open: spend caps, Realtime "Allow public access" off on production,
PostHog (optional).

- Vercel project, env vars, Supabase prod project, run migrations.
- Enable `vcl-scramble-refill` cron with vault secret.
- Realtime settings: turn **off** "Allow public access" (room channels are
  private-only).
- Spend caps on both Supabase and Vercel.
- Playwright smoke test against prod.
- PostHog (optional).
