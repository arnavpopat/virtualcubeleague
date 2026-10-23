# Cube Engine Spec (`src/engine/`)

Pure TypeScript. No DOM, no imports outside the folder. Runs in browser and
Node. Must be deterministic and fully unit-tested.

## 1. State model

Facelet model: 54 stickers, indexed as 6 faces × 9 stickers.

Face order: `U=0, R=1, F=2, D=3, L=4, B=5` (standard, same as kociemba).
Sticker index within a face: 0..8, reading left-to-right, top-to-bottom when
looking straight at that face with the cube in standard orientation
(U on top, F in front). For U the "top" row is the row touching B; for D the
top row touches F.

Default colors: U white, R red, F green, D yellow, L orange, B blue
(user-configurable in renderer only; engine stores face ids, not colors).

```ts
export type Face = 0|1|2|3|4|5;
export type CubeState = Uint8Array; // length 54, values are Face ids
export const solved = (): CubeState => ...; // each face filled with its id
```

Keep *orientation-aware* state: the engine tracks which face id is currently
at each physical position. Rotations (x, y, z) permute all 54 stickers.
`isSolved(state)` = every face's 9 stickers are equal (any orientation).

## 2. Moves

Supported notation tokens:

- Face turns: `U D L R F B`, with suffix `''`, `2`, or `2'` (treat `2'` as `2`).
- Wide turns: `u d l r f b` and `Uw Dw Lw Rw Fw Bw`, same suffixes.
- Slices: `M E S` with suffixes. `M` follows `L` direction; `E` follows `D`;
  `S` follows `F`.
- Rotations: `x y z` with suffixes. `x` follows `R`; `y` follows `U`;
  `z` follows `F`.

Implement each primitive as a permutation on 54 indices (a `Uint8Array` of
length 54 mapping `dst ← src`). Generate `'` and `2` by composing. Wide
turns = face turn + adjacent slice. Rotations = composition of a face turn,
opposite face inverse, and the slice.

Expose:

```ts
export type Move = string;                       // canonical token e.g. "R'", "U2", "x"
export function parseAlg(alg: string): Move[];   // "R U R' U'" → tokens; throws on invalid
export function apply(state: CubeState, m: Move): CubeState; // returns new state
export function applyAll(state: CubeState, ms: Move[]): CubeState;
export function qtm(m: Move): 0|1|2|4;          // quarter-turn metric, rules below
export function htm(m: Move): 0|1|2;            // half-turn metric, rules below
```

Metric rules (one table in `log.ts`, tested per token):

| Move | QTM | HTM |
|---|---|---|
| Rotation `x y z` (any suffix) | 0 | 0 |
| Face or wide turn, quarter (`R`, `r'`, `Uw`) | 1 | 1 |
| Face or wide turn, double (`R2`, `r2`) | 2 | 1 |
| Slice, quarter (`M`, `E'`, `S`) | 2 | 2 |
| Slice, double (`M2`) | 4 | 2 |

A slice moves two outer layers relative to the centers, so it counts as two
turns in both metrics. QTM drives TPS and the `LOW_MOVE_COUNT` / `HIGH_TPS`
flags, so slice-heavy (Roux) solves read higher. Flags are review-only;
retune the thresholds from real data before ever auto-acting on them.

Validate correctness with known identities in tests:
- `R R R R` = identity; `(R U R' U') ×6` = identity; `M2 E2 S2` twice = identity.
- Sexy move `R U R' U'` ×6 returns to solved.
- T-perm applied twice = identity.
- Known scramble → known facelet string (use a few from cubing.js output as
  fixtures; store expected 54-char facelet strings in `tests/engine/fixtures.json`).

## 3. Keymap (cstimer default)

These must match cstimer's virtual cube defaults exactly. Users are muscle-
memorized to them.

**Bind by physical key position: `KeyboardEvent.code`** (e.g. `KeyI`), never
`event.key`. The layout then stays under the same fingers on AZERTY, Dvorak,
etc., and Shift/Caps Lock can't change what a key does. Ignore events with
Ctrl, Meta, or Alt held so browser shortcuts still work. In settings, show
key labels with `navigator.keyboard.getLayoutMap()` where supported, falling
back to the QWERTY character in the table.

| `code` (QWERTY) | Move | `code` (QWERTY) | Move |
|---|---|---|---|
| `KeyI` (i) | R  | `KeyK` (k) | R' |
| `KeyD` (d) | L  | `KeyE` (e) | L' |
| `KeyJ` (j) | U  | `KeyF` (f) | U' |
| `KeyH` (h) | F  | `KeyG` (g) | F' |
| `KeyW` (w) | B  | `KeyO` (o) | B' |
| `KeyS` (s) | D  | `KeyL` (l) | D' |
| `KeyU` (u) | r  | `KeyM` (m) | r' |
| `KeyV` (v) | l  | `KeyR` (r) | l' |
| `KeyT` (t) | x  | `KeyY` (y) | x  |
| `KeyN` (n) | x' | `KeyB` (b) | x' |
| `Semicolon` (;) | y  | `KeyA` (a) | y' |
| `KeyP` (p) | z  | `KeyQ` (q) | z' |
| `KeyX` (x) | M' | `Period` (.) | M' |
| `Digit5` (5) | M  | `Digit6` (6) | M  |
| `Digit2` (2) | E  | `Digit9` (9) | E' |
| `Digit0` (0) | S  | `Digit1` (1) | S' |
| `Comma` (,) | u  | `KeyC` (c) | u' |
| `KeyZ` (z) | d  | `Slash` (/) | d' |

**Verified** against cstimer's source (`src/js/twisty/twistynnn.js`,
`generateCubeKeyMapping`, commit `2547d82`, Sep 2026); `tests/engine/keymap.test.ts`
pins every binding. The first draft of this table had `c`/`,` swapped and was
missing the `1 2 9 0` slice keys. Only the key→move facts were taken; no code.

Not supported: cstimer's `3 4 7 8` keys switch the outer-turn keys to wide
turns until `space` resets them. Our keymap is stateless, so those keys are
unbound.

`?` (Shift+/) is reserved for the key cheat sheet and never turns the cube,
even though `/` is bound to d′.

Settings page lets users rebind. Store as `{ [code]: Move }` JSON in
`profiles.keymap` (e.g. `{ "KeyI": "R" }`). Unbound keys are ignored.

Double turns are produced by pressing the same key twice; there are no
dedicated `2` keys in the default map.

## 4. Move log

```ts
export interface LogEntry { m: Move; t: number } // t = ms since the first turn; first entry t=0
export type MoveLog = LogEntry[];
```

Client records `event.timeStamp` at each keydown (see § 9); on finish,
normalizes so the first turn is `t=0` (inspection rotations precede it, also at `t=0`). Rotations are logged (they're real keypresses and
matter for replay) but count 0 in QTM/HTM.

Also record on the client, for the submit payload:
- `inspection_ms`: time from scramble reveal to first move. Display only;
  the server measures inspection itself (see `docs/API.md`).
- `client_time_ms`: for display only; server ignores it.

Stored as JSONB. Typical solve ≈ 60 entries ≈ 1.5KB.

## 5. Verification (`verify.ts`)

```ts
export interface VerifyResult {
  ok: boolean;            // solved at the end?
  time_ms: number;        // t_last - t_first
  qtm: number; htm: number;
  tps: number;            // qtm / (time_ms/1000)
  peak_tps_2s: number;    // max QTM in any 2s sliding window / 2
  flags: Flag[];
  reason?: string;        // when !ok
}
export type Flag = 'LOW_MOVE_COUNT' | 'HIGH_TPS' | 'UNIFORM_TIMING' | 'EMPTY_LOG' | 'NON_MONOTONIC';

export function verify(scramble: string, log: MoveLog, opts?: {
  maxMoves?: number;     // default 1000
}): VerifyResult;
```

Rules:
- `log` must be non-empty, timestamps non-decreasing, `log[0].t === 0`.
- Reject logs > `maxMoves`.
- Final state after `applyAll(applyAll(solved(), parseAlg(scramble)), moves)`
  must satisfy `isSolved`.
- Solved must also not be reached *before* the last move (client should have
  stopped). If it is, truncate at the first solved index and compute time
  from there (tolerant), but add no flag.
- Flags thresholds (from SPEC § 4): `qtm < 40` → LOW_MOVE_COUNT;
  `peak_tps_2s > 15` → HIGH_TPS; stddev of inter-move intervals < 8ms over
  ≥ 20 moves → UNIFORM_TIMING.

Tests: solved-by-inverse-scramble passes; random junk fails; timestamp
tampering (negative, non-monotonic) fails; solver-length solutions flag.

## 6. Scrambles

- Generated server-side only, random-state, via `cubing` package
  (`import { randomScrambleForEvent } from "cubing/scramble"`) in Node, in
  `src/lib/scramble/generate.ts`. `POST /api/admin/scrambles/refill` tops up
  the `scrambles` table while fewer than 500 are unused; the `vcl-scramble-refill`
  `pg_cron` job calls it every 5 minutes via `pg_net` (docs/API.md,
  docs/ARCHITECTURE.md § 3.1). Manual top-up: `pnpm scrambles:refill`. (The
  original plan, a Supabase Edge Function, was dropped: cubing.js starts a
  worker, which is unverified on the Edge runtime.)
- Format: WCA notation string, e.g. `R U' F2 L D2 B' ...` (~20 moves).
- `scramble.ts` only *applies* a scramble string; it never generates one.
- Check cubing.js's license before shipping and keep it server-side; the
  browser bundle never imports it.

## 7. Timer semantics (client, in `SolveSurface`)

- `reveal` → start inspection countdown (15.00s) from server-adjusted "now".
- First mapped **turn** → `solveStart = event.timeStamp`; inspection ends.
  Rotations (x/y/z) during inspection don't end it; they are logged at `t = 0`
  before the first turn, because the replay needs the orientation.
- If inspection hits 0 with no move → emit DNF, lock input.
- After each move, `if (isSolved(state))` → `solveEnd = event.timeStamp`, lock input,
  emit `{ log, inspection_ms, client_time_ms }`.
- Ignore `keydown` with `repeat === true` and any key while locked.
- Display timer updates via `requestAnimationFrame`, not `setInterval`.

## 8. Renderer contract (`src/renderer/CubeRenderer.ts`)

- Constructor takes a canvas and initial `CubeState`.
- `enqueue(move: Move)`: animates the move. If a move is already animating,
  snap it to its end state instantly and start the new move in the same frame.
  There is no queue (see § 9).
- `setState(state)`: hard-set (used for scramble reveal and replay seek).
- Animation duration: default 120ms, user setting 0–300ms (0 = instant).
- cstimer-style look: no cubie bodies, just 54 floating stickers (0.88 wide,
  dark outline, double-sided) with gaps, so the far faces show through.
  Camera straight in front of F, raised 45° (exactly between F and U), close
  enough (FOV 34°) that the L/R sides peek out; cube centered.
  Chosen over the 3/4 corner view in hand testing. Rotations (x/y/z) rotate
  the whole group.
- Must hit 60fps on an integrated GPU laptop; keep draw calls low (one
  `InstancedMesh` or merged geometry is fine as an optimization later).

## 9. Performance (competitive requirement)

Speed is a core feature. Players hit 10–15 TPS; the cube must never feel
behind the keyboard. Budget: **keypress → visible change ≤ 1 frame (16ms)**,
**zero dropped frames during a solve**. This section adds detail to § 7–8;
the two agree.

### Input path
- One `keydown` listener on `window`, registered outside React. Never route
  moves through React state, context, or `setState`. React only mounts the
  canvas and receives `onFinish`.
- Timestamp moves with `event.timeStamp` (same high-res clock as
  `performance.now()`, but taken when the OS delivered the key, not when the
  handler ran). Use it for the move log.
- Apply the move to the engine synchronously inside the handler, then hand
  it to the renderer. No awaits, no microtask hops.
- `preventDefault()` on mapped keys so the browser never scrolls or
  triggers shortcuts.

### Engine hot path
- Precompute every move's permutation once at module load (`Uint8Array(54)`
  per token).
- Add `applyInPlace(state, m, scratch)` for the client hot path: two
  preallocated buffers, swap, zero allocation. Keep the pure `apply` for
  server verification and tests.
- `isSolved` is a 54-byte scan with early exit; call it after every move.

### Renderer
- `MeshBasicMaterial` (or `MeshLambertMaterial` with one light). No shadows,
  no post-processing, no environment maps.
- `WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })`,
  `setPixelRatio(Math.min(devicePixelRatio, 2))`.
- Zero allocations per frame: reuse `Quaternion`, `Vector3`, and `Matrix4`
  instances, so the garbage collector never pauses mid-solve.
- Turn animation: rotate the 9 affected cubies about the axis; on completion
  **snap** each cubie's position to the integer grid and its quaternion to the
  nearest 90° orientation, so float drift never accumulates over a long solve.
- **Interrupting, not queueing:** when a new move arrives while one is
  animating, finish the current animation instantly (snap) and start the new
  one in the same frame. The visual state is never more than one move behind
  the engine.
- Animation duration setting: 0–300ms, default 120ms. **0 = instant** (many
  keyboard cubers prefer it). Ease-in-out (sine) curve: a sharp ease-out at
  60ms felt too snappy in hand testing. Interrupting keeps fast solving
  responsive regardless of duration.
- Run the `requestAnimationFrame` loop only while something is animating or
  the timer is visible; render on demand otherwise.
- Pause rendering when the tab is hidden.

### Timer display
- Update the timer by writing `textContent` on a DOM node from the rAF loop.
  Not React state.
- The displayed time is cosmetic; the official time comes from the move log.

### Verification & tooling
- Dev overlay (toggle with `` ` ``): FPS, frame-time max, and
  input-to-render latency (`event.timeStamp` → the rAF that drew it).
- Playwright perf test: inject 300 moves at 20 TPS via synthetic keydown
  events; assert engine state is correct at the end, no frame > 25ms, and the
  overlay's p95 input→draw latency within one frame: < 18ms (one 60Hz frame is
  16.7ms and the wait for vsync dominates; a strict 16ms limit measured 15.7–16.1ms
  across runs, i.e. flaky at the physical limit). Chromium, headless GPU flags.
- Engine microbenchmark in Vitest: 1M `applyInPlace` calls < 200ms in Node.

## 10. Analysis, recognition and the cross solver (Phase 9)

Pure engine modules (no DOM, no outside imports), imported directly
(`@/engine/analysis`, `@/engine/recognize`, `@/engine/crossSolver`), not through
`@/engine`, so the solve surface doesn't load case data it doesn't need.

- **`pieces.ts`:** the 8 corners and 12 edges as sticker groups (from
  `STICKER_POSITIONS`); `pieceSolved` compares each sticker with its face's center,
  so every check works in any orientation. Cross, F2L slots, a uniform face, and the
  24 whole-cube orientations (`orient(state, upColor, frontColor?)`).
- **`crossSolver.ts`:** optimal cross by breadth-first search over the 4 cross edges'
  sticker positions (190,080 states, one table per color, built on first use, a few
  ms). Face turns, half-turn metric, at most 8 moves. Verified against the published
  depth distribution 1 / 15 / 158 / 1394 / 9809 / 46381 / 97254 / 34966 / 102.
  `bestCross` is color neutral. Expects centers at home (a scrambled cube).
- **`cases/`:** `oll.ts` (57), `pll.ts` (21), `f2l.ts` (41, front-right slot, cross on
  D). Each case: `id`, `name`, `group`, `algs`, optional `setup` (default: the inverse
  of `algs[0]`). F2L 29, 40 and 41 were found by computer search (shortest in
  <R, U, F>); within an F2L group the order may differ from other sites.
  `cases/verify.ts`: what a start state and a solved state are for each set, and
  `algSolvesCase` (the check for a player's own algorithm).
- **`recognize.ts`:** fingerprints normalized over the 4 AUFs: OLL = which last-layer
  stickers show the top color; PLL = the side colors around the top, relabeled by
  first appearance (so pre-AUF, post-AUF and color scheme don't matter); F2L = where
  the pair's 5 stickers are. The fingerprint → id tables are generated from the case
  files. `recognizeOll/Pll(state, topColor)` (`skip` when there's nothing to do),
  `recognizeF2l(state, crossColor, [sideColor, sideColor])`.
- **`analysis.ts`:** `analyze(scramble, log)` replays the log and records the first
  move at which the cross (first face to complete; its color is then fixed), 1-4
  solved slots, the opposite face uniform (OLL) and the solve (PLL) are done. Per
  stage: end time, duration, QTM, TPS, and the recognition pause (previous stage's end
  to this stage's first move). Skips are zero-move stages with case `skip`.
  `method: "other"` when the log doesn't solve the cube or no cross is complete
  before half the turns.
- **Tests:** `tests/engine/cases.test.ts` verifies every case (setup is a start
  state, every algorithm solves it after some AUF, recognized under every AUF, 57/21/41
  distinct fingerprints) plus known group facts; `analysis.test.ts` uses scripted
  solves built backwards so each split is exact; `crossSolver.test.ts` checks the
  distribution and brute-force optimal lengths.
