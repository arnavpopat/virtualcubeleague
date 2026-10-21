// Server-side solve verification: replay the log on the scramble. See docs/CUBE_ENGINE.md § 5.
import { isSolved, applyInPlace } from "./cube";
import { countHtm, countQtm, minIntervalStdDev, peakTps, tps, type LogEntry } from "./log";
import { normalizeMove, type Move } from "./moves";
import { applyScramble } from "./scramble";

export type Flag = "LOW_MOVE_COUNT" | "HIGH_TPS" | "UNIFORM_TIMING" | "EMPTY_LOG" | "NON_MONOTONIC";

export interface VerifyResult {
  ok: boolean; // solved at the end?
  time_ms: number; // t_last - t_first, rounded to whole ms
  qtm: number;
  htm: number;
  tps: number; // qtm / (time_ms / 1000)
  peak_tps_2s: number; // max QTM in any 2s window / 2
  flags: Flag[];
  reason?: string; // when !ok
}

// Thresholds from docs/SPEC.md § 4. Flags are for review only.
// Computer solutions of random-state scrambles measure 27–35 QTM (tests/engine/fixtures.json);
// human solves are rarely under ~45. SPEC said 30, which missed most solver output.
export const LOW_MOVE_COUNT_QTM = 40;
export const HIGH_TPS_PEAK = 15;
export const UNIFORM_TIMING_STDDEV_MS = 8;
export const UNIFORM_TIMING_MIN_MOVES = 20;
export const DEFAULT_MAX_MOVES = 1000;

const fail = (reason: string, flags: Flag[] = []): VerifyResult => ({
  ok: false, time_ms: 0, qtm: 0, htm: 0, tps: 0, peak_tps_2s: 0, flags, reason,
});

export function verify(
  scramble: string,
  log: readonly LogEntry[],
  opts: { maxMoves?: number } = {},
): VerifyResult {
  const maxMoves = opts.maxMoves ?? DEFAULT_MAX_MOVES;
  if (!Array.isArray(log) || log.length === 0) return fail("empty log", ["EMPTY_LOG"]);
  if (log.length > maxMoves) return fail(`more than ${maxMoves} moves`);

  const moves: Move[] = [];
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (typeof e?.t !== "number" || !Number.isFinite(e.t)) return fail(`bad timestamp at move ${i}`);
    if (i === 0 && e.t !== 0) return fail("first move must be at t=0");
    if (i > 0 && e.t < log[i - 1].t) return fail(`timestamps go backwards at move ${i}`, ["NON_MONOTONIC"]);
    try {
      moves.push(normalizeMove(e.m));
    } catch {
      return fail(`invalid move at ${i}`);
    }
  }

  let state;
  try {
    state = applyScramble(scramble);
  } catch {
    return fail("invalid scramble");
  }

  // Replay; stop at the first solved state. Moves after it are ignored (the client should have stopped).
  const scratch = new Uint8Array(54);
  let solvedAt = -1;
  for (let i = 0; i < moves.length; i++) {
    applyInPlace(state, moves[i], scratch);
    if (isSolved(state)) {
      solvedAt = i;
      break;
    }
  }
  if (solvedAt < 0) return fail("not solved");

  const used = log.slice(0, solvedAt + 1).map((e, i) => ({ m: moves[i], t: e.t }));
  const timeMs = used[solvedAt].t;
  const q = countQtm(used);
  const peak = peakTps(used);
  const sd = minIntervalStdDev(used, UNIFORM_TIMING_MIN_MOVES);

  const flags: Flag[] = [];
  if (q < LOW_MOVE_COUNT_QTM) flags.push("LOW_MOVE_COUNT");
  if (peak > HIGH_TPS_PEAK) flags.push("HIGH_TPS");
  if (sd !== null && sd < UNIFORM_TIMING_STDDEV_MS) flags.push("UNIFORM_TIMING");

  return {
    ok: true,
    time_ms: Math.round(timeMs),
    qtm: q,
    htm: countHtm(used),
    tps: tps(q, timeMs),
    peak_tps_2s: peak,
    flags,
  };
}
