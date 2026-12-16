# VirtualCubeLeague (VCL)

Ranked 1v1 virtual speedcubing. Players solve a 3x3 cube with the keyboard
(cstimer-style virtual cube). Three modes: Solo practice, Async Ranked
(matchmade by rating, opponent may have already solved), and Live Private
Match (share a link, race in real time).

Read these before writing code, in this order:

1. `docs/SPEC.md` — product rules. The source of truth for behavior.
2. `docs/ARCHITECTURE.md` — system design, data flow, security model.
3. `docs/CUBE_ENGINE.md` — cube state model, keymap, move log, verification.
4. `docs/RATING.md` — Glicko-2 rating system.
5. `supabase/schema.sql` — database schema, RLS, SQL functions.
6. `docs/API.md` — server endpoints and realtime events.
7. `docs/BUILD_ORDER.md` — phased implementation plan. Follow it in order.
8. `docs/TODO.md` — deferred work outside the phases (e.g. Google sign-in).

## Stack (do not substitute without asking)

- Next.js 15, App Router, TypeScript strict, React 19
- Tailwind CSS
- Supabase: Postgres, Auth, Realtime (Broadcast + Presence), RLS
- `@supabase/supabase-js` + `@supabase/ssr`
- three.js for the 3D cube renderer (plain three.js, not react-three-fiber)
- `cubing` (cubing.js) **server-side only**, for random-state scrambles
- Stripe (`stripe` SDK, server only) for Premium subscriptions
- Vitest for unit tests, Playwright for e2e
- pnpm
- Deployed on Vercel (app) + Supabase (backend)

## Hard rules

- **The cube engine (`src/engine/`) has zero dependencies and no DOM access.**
  It must run identically in the browser and in Node (server verification).
- **Never trust client-reported times.** The server recomputes solve time
  from the move log and verifies the solve by replaying moves on the scramble.
  See `docs/CUBE_ENGINE.md` § Verification.
- **Scrambles are generated server-side** and revealed only when a player
  commits to a solve. Revealing a scramble creates a participant row with
  `started_at`. No submission before the deadline = DNF.
- **All rating updates happen in Postgres functions** (`supabase/schema.sql`),
  never in client code.
- **No streaming of opponent moves during a race.** Opponents only see a
  status (`solving` / `finished`) until both are done. Replays are shown
  only after the match resolves.
- **Live room channels are private.** Only members receive; clients never
  send broadcasts (RLS on `realtime.messages`). The round scramble is fetched
  with `room_round_scramble` at `starts_at`, never broadcast.
- **The cube must be fast.** Follow `docs/CUBE_ENGINE.md` § 9 Performance:
  input outside React, zero per-frame allocation, interrupting animations.
- Do not copy code from cstimer (GPL-3.0). Write the engine from the spec.
- Do not use the word "Rubik's" anywhere in UI or marketing copy. Use "cube".
- Share pages and preview images name **only the sharer**: a ranked opponent
  appears as a rating, other players not at all. They never show a scramble.
- **Premium gating is server-side** (RLS + `has_premium()`), never by hiding
  things in the client. Nothing that affects competition (rating, matchmaking,
  inspection, solve rules) is ever premium. `premium_until` is set only by the
  Stripe webhook (`billing_sync`). Stripe keys: sandbox (`sk_test_`) locally and
  on previews; live keys only in Vercel Production, never in files or chat.
- Private (link) matches, Daily events and challenge links are **unrated**. Only matchmade Async
  Ranked (including ghost matches) affects rating.

## Commands

```
pnpm dev              # next dev
pnpm build
pnpm test             # vitest run
pnpm test:watch
pnpm e2e              # playwright test
pnpm lint
pnpm typecheck        # tsc --noEmit
pnpm test:db          # schema tests on a THROWAWAY plain Postgres (PG* env vars), never Supabase;
                      # also fails if schema.sql and supabase/migrations/ describe different schemas
supabase db push      # apply new migrations to the linked hosted project
pnpm gen:types        # supabase gen types typescript --linked > src/lib/database.types.ts
pnpm stripe:setup     # Premium product, prices, portal config in the Stripe sandbox (idempotent)
stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to localhost:3100/api/stripe/webhook
                      # sandbox webhooks to the local dev server (CLI 1.55+ needs --events)
pnpm analysis:backfill  # analyze solves that have no solve_analysis (local dev server)
pnpm demo:players     # dev DB only: 20 demo players (--remove deletes them)
```

Supabase has two **hosted** projects (no local Docker):

- **Production** `cdjdsyqairsvtnbborxx`: virtualcubeleague.com. Real players.
  Keys in `.env.prod.local`. Has both crons (housekeeping, scramble refill).
- **Dev** `hasubfdvcnxmlkdmstud`: local development and e2e tests. Keys in
  `.env.dev.local`; `.env.local` is a copy of it (what `next dev`, Playwright and
  scripts read). The CLI is linked here. No refill cron: top up the pool with
  `pnpm scrambles:refill`.

All `.env*` files are git-ignored; never print or commit their values.
Schema changes: edit `supabase/schema.sql`, add a new timestamped file in
`supabase/migrations/` with just the change, run `pnpm test:db`, then
`supabase db push` (dev), run the tests, and only then push to production:
`supabase link --project-ref cdjdsyqairsvtnbborxx && supabase db push`, then
link back to dev. Never edit a migration that has already been pushed.
`supabase db reset --linked` wipes the linked DB: never against production.
Port 3000 may be taken by another local app; use `next dev -p 3100`.
Never run `next build` into `.next` while a dev server may be running (it
breaks it): use `pnpm build:check` (outputs to `.next-build`). e2e runs its own
dev server on port 3200 with `.next-e2e`.

## Deployment

- GitHub: `arnavpopat/virtualcubeleague` (private). Vercel builds every push:
  `main` → production at https://virtualcubeleague.com (custom domain on Vercel;
  also https://virtualcubeleague.vercel.app); other branches
  and PRs get preview URLs
  (`virtualcubeleague-git-<branch>-arnavpopat2009-gmailcoms-projects.vercel.app`),
  which sit behind Vercel login by default.
- Production uses the production Supabase project. Vercel **Preview** env vars
  should point at the dev project, so preview deploys never touch real data.
- Vercel env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (public by design), `SUPABASE_SERVICE_ROLE_KEY` (Sensitive). `NEXT_PUBLIC_*`
  values are baked in at build time: changing them needs a redeploy.
- Supabase Auth redirect allowlist must include the production URL and the
  preview wildcard, or emailed links fall back to the Site URL.
- Smoke-test a deploy with Playwright: `E2E_BASE_URL=<url> pnpm exec playwright test <spec>`.
  Against production, add `E2E_ENV_FILE=.env.prod.local` so test users are created
  (and cleaned up) in the database the site actually uses.

## Project layout

```
src/
  engine/           pure cube logic: state, moves, keymap, scramble apply, verify
  renderer/         three.js cube renderer (browser only)
  lib/              supabase clients, glicko2, utils
  app/              Next.js routes
    (marketing)/    landing page
    solo/           practice mode
    ranked/         async ranked queue + match pages
    r/[code]/       live private rooms
    api/            route handlers (see docs/API.md)
  components/
supabase/
  schema.sql        full schema; keep this the single source of truth
  seed.sql
  migrations/       timestamped migrations (applied with `supabase db push`)
docs/
tests/
  engine/           vitest, exhaustive engine tests
  db/               schema security/behavior tests (plain Postgres + Supabase stub)
  e2e/              playwright
```

## Conventions

- Server Actions or Route Handlers for mutations; RPC (`supabase.rpc`) for
  anything that must be atomic (claiming a match, submitting a solve).
- Every table has RLS enabled. Clients read through views/RLS, write only
  through SQL functions marked `security definer`. Exceptions (non-competitive, own rows
  only by RLS): `trainer_attempts` (insert), `trainer_case_prefs.status`, and
  `profiles.username` / `keymap` / `settings`.
- Supabase grants `anon`/`authenticated` full access to new tables, and a
  column-level revoke does nothing while that grant exists. When you add a
  table or column, follow the grants section of `supabase/schema.sql`:
  revoke table-wide, grant only safe columns. Give every new function an
  explicit `EXECUTE` grant. Run `tests/db/run.sh` after any schema change.
- Keep `src/engine` 100% covered by tests. It's the trust boundary.
- Prefer small files. One React component per file.
- Commit after each phase in `docs/BUILD_ORDER.md` with a message naming the
  phase.
