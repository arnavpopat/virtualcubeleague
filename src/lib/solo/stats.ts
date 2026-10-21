// Session statistics (WCA-style averages). A time of null is a DNF.

export type Time = number | null;

/** One solo solve as kept in the session list. */
export interface SoloSolve {
  time: Time;
  qtm: number;
  tps: number;
  scramble: string;
  at: number;
}

/** Best non-DNF time, or null. */
export function best(times: readonly Time[]): number | null {
  let b: number | null = null;
  for (const t of times) if (t !== null && (b === null || t < b)) b = t;
  return b;
}

/**
 * Average of the last `n` times, dropping the single best and worst (DNF counts
 * as worst). Returns "DNF" if more than one DNF, null if fewer than `n` solves.
 */
export function averageOf(times: readonly Time[], n: number): number | "DNF" | null {
  if (times.length < n) return null;
  const last = times.slice(-n);
  if (last.filter((t) => t === null).length > 1) return "DNF";
  const sorted = last.map((t) => (t === null ? Infinity : t)).sort((a, b) => a - b);
  const kept = sorted.slice(1, -1);
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}
