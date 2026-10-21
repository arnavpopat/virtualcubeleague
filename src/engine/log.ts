// Move log: the record of a solve, plus timing statistics. See docs/CUBE_ENGINE.md § 4.
import { type Move, htm, qtm } from "./moves";

/** `t` = ms since the first move; the first entry has t = 0. */
export interface LogEntry {
  m: Move;
  t: number;
}
export type MoveLog = LogEntry[];

/** Shift raw timestamps (e.g. event.timeStamp) so the first move is t = 0. */
export function normalizeLog(raw: readonly LogEntry[]): MoveLog {
  if (raw.length === 0) return [];
  const t0 = raw[0].t;
  return raw.map((e) => ({ m: e.m, t: e.t - t0 }));
}

export function countQtm(log: readonly LogEntry[]): number {
  let n = 0;
  for (const e of log) n += qtm(e.m);
  return n;
}

export function countHtm(log: readonly LogEntry[]): number {
  let n = 0;
  for (const e of log) n += htm(e.m);
  return n;
}

/** Turns per second; 0 when no time has elapsed. */
export function tps(turns: number, timeMs: number): number {
  return timeMs > 0 ? turns / (timeMs / 1000) : 0;
}

/** Highest QTM inside any `windowMs` window (starting at a move), as turns per second. */
export function peakTps(log: readonly LogEntry[], windowMs = 2000): number {
  let best = 0;
  let sum = 0;
  let hi = 0;
  for (let lo = 0; lo < log.length; lo++) {
    while (hi < log.length && log[hi].t - log[lo].t < windowMs) sum += qtm(log[hi++].m);
    best = Math.max(best, sum);
    sum -= qtm(log[lo].m);
  }
  return best / (windowMs / 1000);
}

/**
 * Smallest standard deviation (ms) of inter-move intervals over any run of
 * `windowMoves` consecutive moves; null when the log is shorter than that.
 * Very low values mean machine-like timing (a macro).
 */
export function minIntervalStdDev(log: readonly LogEntry[], windowMoves = 20): number | null {
  if (log.length < windowMoves) return null;
  let best = Infinity;
  for (let start = 0; start + windowMoves <= log.length; start++) {
    const n = windowMoves - 1;
    let mean = 0;
    for (let i = start + 1; i < start + windowMoves; i++) mean += log[i].t - log[i - 1].t;
    mean /= n;
    let variance = 0;
    for (let i = start + 1; i < start + windowMoves; i++) variance += (log[i].t - log[i - 1].t - mean) ** 2;
    best = Math.min(best, Math.sqrt(variance / n));
  }
  return best;
}
