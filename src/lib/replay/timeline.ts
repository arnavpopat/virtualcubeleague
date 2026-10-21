// Replay timing: a replay is just (scramble, MoveLog) played against a clock
// (docs/ARCHITECTURE.md § 7). Pure; no DOM.
import { type CubeState, type LogEntry, applyInPlace } from "@/engine";

/** Number of moves with t <= time (logs are sorted by t). */
export function countAt(moves: readonly LogEntry[], time: number): number {
  let lo = 0;
  let hi = moves.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (moves[mid].t <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** State after the first `n` moves, starting from `start` (not mutated). */
export function stateAfter(start: CubeState, moves: readonly LogEntry[], n: number): CubeState {
  const s = start.slice();
  const scratch = new Uint8Array(54);
  for (let i = 0; i < n; i++) applyInPlace(s, moves[i].m, scratch);
  return s;
}

/** Length of the longest log, in ms. */
export function duration(logs: readonly (readonly LogEntry[])[]): number {
  let d = 0;
  for (const l of logs) if (l.length) d = Math.max(d, l[l.length - 1].t);
  return d;
}
