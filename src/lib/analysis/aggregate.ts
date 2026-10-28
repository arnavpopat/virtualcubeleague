// Stage aggregates on /stats (new_docs/SPEC_2.md § 2.3): the average split per stage, the
// slowest OLL / PLL cases, and the average recognition pause per stage. Pure; the rows are the
// player's CFOP-analyzed solves, oldest first.
import type { Stage, StageSplit } from "@/engine/analysis";

export interface AnalysisLite {
  stages: StageSplit[];
  cross_ms: number | null;
  f2l_ms: number | null;
  oll_ms: number | null;
  pll_ms: number | null;
  oll_case: string | null;
  pll_case: string | null;
}

export interface Splits {
  cross: number;
  f2l: number;
  oll: number;
  pll: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Average ms per stage group, or null for no rows. */
export function averageSplits(rows: readonly AnalysisLite[]): Splits | null {
  if (!rows.length) return null;
  return {
    cross: mean(rows.map((r) => r.cross_ms ?? 0)),
    f2l: mean(rows.map((r) => r.f2l_ms ?? 0)),
    oll: mean(rows.map((r) => r.oll_ms ?? 0)),
    pll: mean(rows.map((r) => r.pll_ms ?? 0)),
  };
}

export interface CaseTime {
  id: string;
  avg: number;
  count: number;
}

/** Cases seen at least `min` times (skips left out), slowest average stage time first. */
export function slowestCases(rows: readonly AnalysisLite[], kind: "oll" | "pll", min = 3, top = 5): CaseTime[] {
  const by = new Map<string, number[]>();
  for (const r of rows) {
    const id = kind === "oll" ? r.oll_case : r.pll_case;
    const ms = kind === "oll" ? r.oll_ms : r.pll_ms;
    if (!id || id === "skip" || ms === null) continue;
    by.set(id, [...(by.get(id) ?? []), ms]);
  }
  return [...by]
    .filter(([, ms]) => ms.length >= min)
    .map(([id, ms]) => ({ id, avg: mean(ms), count: ms.length }))
    .sort((a, b) => b.avg - a.avg || a.id.localeCompare(b.id))
    .slice(0, top);
}

/**
 * Average recognition pause before each stage after the cross, over the solves where that
 * stage had moves (a skipped stage has no pause to average). Null where no solve had moves.
 */
export function averagePauses(rows: readonly AnalysisLite[]): { stage: Stage; avg: number | null }[] {
  const stages: Stage[] = ["f2l1", "f2l2", "f2l3", "f2l4", "oll", "pll"];
  return stages.map((stage) => {
    const ms = rows.flatMap((r) => r.stages.filter((s) => s.stage === stage && s.moves > 0).map((s) => s.pause_ms));
    return { stage, avg: ms.length ? mean(ms) : null };
  });
}
