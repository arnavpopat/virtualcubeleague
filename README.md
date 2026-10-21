# VirtualCubeLeague — project docs

Drop this folder's contents into the root of your new project, open Claude Code
there, and say:

> Read CLAUDE.md and the docs it references, then start Phase 0 of docs/BUILD_ORDER.md.

Files:
- CLAUDE.md                 Claude Code's standing instructions
- docs/SPEC.md              product rules (source of truth)
- docs/ARCHITECTURE.md      system design, data flow, security
- docs/CUBE_ENGINE.md       cube model, keymap, move log, verification
- docs/RATING.md            Glicko-2
- docs/API.md               RPCs, route handlers, realtime events
- docs/BUILD_ORDER.md       8 phases with done-criteria
- docs/TODO.md              deferred items (Google sign-in, SMTP, …)
- supabase/schema.sql       full Postgres schema, RLS + column grants, functions, cron
- tests/db/                 schema security & behavior tests (run.sh; all PASS as shipped)
