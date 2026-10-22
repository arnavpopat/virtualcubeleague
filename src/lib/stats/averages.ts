// Solve statistics (new_docs/SPEC_2.md § 2.2), computed in the browser from the player's own
// solves. A time of null is a DNF. Pure, so the Web Worker, pages and tests share it.

export type Time = number | null;
/** An average: ms, "DNF", or null when there aren't enough solves yet. */
export type Avg = number | "DNF" | null;

/** WCA-style trimming: drop ~5% from each end, at least 1 (ao5/ao12: 1, ao50: 3, ao100: 5, ao1000: 50). */
export function trimCount(n: number): number {
  return Math.max(1, Math.ceil(n * 0.05));
}

/**
 * aoN for every window of n consecutive solves (index i = the window ending at solve i; null
 * before the first full window). More DNFs than the trimmed count makes the average a DNF.
 * Sliding sorted window: O(len · n), fine for ao1000 over 10k solves.
 */
export function rollingAverage(times: readonly Time[], n: number): Avg[] {
  const out: Avg[] = new Array(times.length).fill(null);
  if (n < 3) throw new Error("use rollingMean below 3");
  const t = trimCount(n);
  const win: number[] = []; // sorted; DNF = Infinity
  let dnfs = 0;
  for (let i = 0; i < times.length; i++) {
    const v = times[i] ?? Infinity;
    win.splice(lowerBound(win, v), 0, v);
    if (v === Infinity) dnfs++;
    if (i >= n) {
      const old = times[i - n] ?? Infinity;
      win.splice(lowerBound(win, old), 1);
      if (old === Infinity) dnfs--;
    }
    if (i >= n - 1) {
      if (dnfs > t) out[i] = "DNF";
      else {
        let sum = 0;
        for (let k = t; k < n - t; k++) sum += win[k];
        out[i] = sum / (n - 2 * t);
      }
    }
  }
  return out;
}

/** moN (plain mean) for every window; any DNF makes it a DNF. */
export function rollingMean(times: readonly Time[], n: number): Avg[] {
  const out: Avg[] = new Array(times.length).fill(null);
  let sum = 0;
  let dnfs = 0;
  for (let i = 0; i < times.length; i++) {
    if (times[i] === null) dnfs++;
    else sum += times[i]!;
    if (i >= n) {
      if (times[i - n] === null) dnfs--;
      else sum -= times[i - n]!;
    }
    if (i >= n - 1) out[i] = dnfs ? "DNF" : sum / n;
  }
  return out;
}

function lowerBound(a: readonly number[], v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const better = (a: Avg, b: Avg) => typeof a === "number" && (typeof b !== "number" || a < b);

export const AVERAGES = [
  { key: "mo3", n: 3, mean: true },
  { key: "ao5", n: 5 },
  { key: "ao12", n: 12 },
  { key: "ao50", n: 50 },
  { key: "ao100", n: 100 },
  { key: "ao1000", n: 1000 },
] as const;
export type AvgKey = (typeof AVERAGES)[number]["key"];
export type PbKey = "single" | AvgKey;

export interface Pb {
  /** Best ever (null: none yet). */
  best: Avg;
  /** Index of the solve that completed the best. */
  at: number | null;
  /** The latest value (current single / current average). */
  current: Avg;
}

export interface PbEvent {
  kind: PbKey;
  value: number;
  /** Index of the solve that set it. */
  at: number;
}

export interface StatsResult {
  count: number;
  dnfs: number;
  /** Mean and standard deviation of completed solves. */
  mean: number | null;
  sd: number | null;
  worst: number | null;
  /** Total time spent solving (completed solves), ms. */
  totalMs: number;
  pbs: Record<PbKey, Pb>;
  /** Every new PB for single / ao5 / ao12 / ao100, oldest first. */
  history: PbEvent[];
  /** Rolling series for the trend chart, one value per solve. */
  series: { ao5: Avg[]; ao12: Avg[]; ao100: Avg[] };
}

const HISTORY: PbKey[] = ["single", "ao5", "ao12", "ao100"];

/** Everything /stats shows, from solves in chronological order. */
export function computeStats(times: readonly Time[]): StatsResult {
  const done = times.filter((t): t is number => t !== null);
  const mean = done.length ? done.reduce((a, b) => a + b, 0) / done.length : null;
  const sd = done.length > 1 && mean !== null
    ? Math.sqrt(done.reduce((a, b) => a + (b - mean) ** 2, 0) / (done.length - 1))
    : null;

  const rolling: Record<PbKey, Avg[]> = { single: times.map((t) => (t === null ? "DNF" : t)) } as Record<PbKey, Avg[]>;
  for (const a of AVERAGES) rolling[a.key] = "mean" in a ? rollingMean(times, a.n) : rollingAverage(times, a.n);

  const pbs = {} as Record<PbKey, Pb>;
  const history: PbEvent[] = [];
  for (const key of Object.keys(rolling) as PbKey[]) {
    const s = rolling[key];
    let best: Avg = null;
    let at: number | null = null;
    for (let i = 0; i < s.length; i++) {
      if (better(s[i], best)) {
        best = s[i];
        at = i;
        if (HISTORY.includes(key)) history.push({ kind: key, value: s[i] as number, at: i });
      } else if (best === null && s[i] === "DNF") {
        best = "DNF";
      }
    }
    pbs[key] = { best, at, current: s.length ? s[s.length - 1] : null };
  }
  history.sort((a, b) => a.at - b.at || HISTORY.indexOf(a.kind) - HISTORY.indexOf(b.kind));

  return {
    count: times.length,
    dnfs: times.length - done.length,
    mean, sd,
    worst: done.length ? Math.max(...done) : null,
    totalMs: done.reduce((a, b) => a + b, 0),
    pbs, history,
    series: { ao5: rolling.ao5, ao12: rolling.ao12, ao100: rolling.ao100 },
  };
}
