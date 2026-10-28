// The Move log view (new_docs/SPEC_2.md § 2.5): moves grouped by CFOP stage, the gap before
// each move, TPS over time, and a plain-text reconstruction. Pure; no DOM.
import { type LogEntry, qtm } from "@/engine";
import type { StageSplit } from "@/engine/analysis";
import { formatTime } from "@/lib/format";
import { STAGE_LABEL, caseLabel } from "./labels";

/** Gaps longer than this are highlighted as pauses. */
export const PAUSE_MS = 300;

/**
 * For each move, the index of the stage it belongs to. A stage's `moves` is the QTM of its slice
 * of the log, so walking the log by QTM finds the same boundaries the analysis used: a rotation
 * right after a stage's last turn goes with the next stage, and a skipped stage gets no moves.
 */
export function stageIndexes(moves: readonly LogEntry[], stages: readonly StageSplit[]): number[] {
  const targets: number[] = [];
  let total = 0;
  for (const s of stages) targets.push((total += s.moves));
  const out: number[] = [];
  let k = 0;
  let done = 0;
  for (const e of moves) {
    while (k < stages.length - 1 && done >= targets[k]) k++;
    out.push(k);
    done += qtm(e.m);
  }
  return out;
}

/** Ms since the previous move (the first move: since the timer started, i.e. its own t). */
export function gaps(moves: readonly LogEntry[]): number[] {
  return moves.map((e, i) => e.t - (i ? moves[i - 1].t : 0));
}

export interface TpsPoint {
  t: number;
  tps: number;
}

/** TPS (QTM) over a rolling window ending at t, sampled every `step` ms from 0 to the last move. */
export function rollingTps(moves: readonly LogEntry[], windowMs = 1000, step = 50): TpsPoint[] {
  if (!moves.length) return [];
  const end = moves[moves.length - 1].t;
  const out: TpsPoint[] = [];
  let lo = 0;
  let hi = 0;
  let sum = 0;
  for (let t = 0; ; t = Math.min(t + step, end)) {
    while (hi < moves.length && moves[hi].t <= t) sum += qtm(moves[hi++].m);
    while (lo < hi && moves[lo].t <= t - windowMs) sum -= qtm(moves[lo++].m);
    out.push({ t, tps: sum / (windowMs / 1000) });
    if (t >= end) return out;
  }
}

const secs = (ms: number) => `${(ms / 1000).toFixed(2)}s`;

/**
 * The usual text reconstruction: the scramble, then the solution one stage per line with
 * `// cross`, `// pair 1`, … comments and stage times, then the totals. Without stages, the
 * solution on one line.
 */
export function reconstruction(
  scramble: string, moves: readonly LogEntry[], stages: readonly StageSplit[] | null,
  cases: { oll: string | null; pll: string | null }, totals: { timeMs: number; qtm: number },
): string {
  const lines = [`Scramble: ${scramble}`, ""];
  if (stages?.length) {
    const idx = stageIndexes(moves, stages);
    stages.forEach((s, k) => {
      const alg = moves.filter((_, i) => idx[i] === k).map((e) => e.m).join(" ");
      const name = STAGE_LABEL[s.stage].replace(/^Pair/, "pair").replace(/^Cross/, "cross");
      const kase = s.stage === "oll" ? cases.oll : s.stage === "pll" ? cases.pll : null;
      const what = kase && kase !== "skip" ? `${name} (${caseLabel(kase)})` : name;
      lines.push(alg ? `${alg} // ${what} ${secs(s.duration_ms)}` : `// ${what} skip`);
    });
  } else {
    lines.push(moves.map((e) => e.m).join(" "));
  }
  const tps = totals.timeMs > 0 ? totals.qtm / (totals.timeMs / 1000) : 0;
  lines.push("", `${formatTime(totals.timeMs)}, ${totals.qtm} QTM, ${tps.toFixed(2)} TPS`);
  return lines.join("\n");
}
