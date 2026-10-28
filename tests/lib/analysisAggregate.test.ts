import { describe, expect, it } from "vitest";
import type { Stage } from "@/engine/analysis";
import { type AnalysisLite, averagePauses, averageSplits, slowestCases } from "@/lib/analysis/aggregate";

const stage = (s: Stage, moves: number, pause_ms: number) => ({ stage: s, moves, pause_ms, end_ms: 0, duration_ms: 0, tps: 0 });
const row = (oll: string, ollMs: number, pll: string, pllMs: number, pauses: number[] = [0, 0, 0, 0, 0, 0]): AnalysisLite => ({
  stages: [stage("cross", 5, 0), ...(["f2l1", "f2l2", "f2l3", "f2l4", "oll", "pll"] as Stage[]).map((s, k) => stage(s, pauses[k] < 0 ? 0 : 7, Math.max(0, pauses[k])))],
  cross_ms: 2000, f2l_ms: 8000, oll_ms: ollMs, pll_ms: pllMs, oll_case: oll, pll_case: pll,
});

describe("averageSplits", () => {
  it("averages each stage group, a skip counting as zero", () => {
    expect(averageSplits([])).toBeNull();
    expect(averageSplits([row("OLL-1", 2000, "PLL-T", 3000), row("skip", 0, "PLL-T", 2000)]))
      .toEqual({ cross: 2000, f2l: 8000, oll: 1000, pll: 2500 });
  });
});

describe("slowestCases", () => {
  const rows = [
    ...[3000, 3200, 3400].map((ms) => row("OLL-1", ms, "PLL-T", 1500)),
    ...[2000, 2000, 2000, 2000].map((ms) => row("OLL-27", ms, "PLL-Ua", 1000)),
    row("OLL-2", 9000, "skip", 0), // seen once: not enough to rank
    row("skip", 0, "PLL-T", 2500),
  ];

  it("ranks cases seen at least 3 times, slowest first, without skips", () => {
    expect(slowestCases(rows, "oll")).toEqual([
      { id: "OLL-1", avg: 3200, count: 3 },
      { id: "OLL-27", avg: 2000, count: 4 },
    ]);
    expect(slowestCases(rows, "pll")).toEqual([
      { id: "PLL-T", avg: 1750, count: 4 },
      { id: "PLL-Ua", avg: 1000, count: 4 },
    ]);
    expect(slowestCases(rows, "oll", 3, 1)).toHaveLength(1);
  });
});

describe("averagePauses", () => {
  it("averages each stage's pause over the solves where it had moves", () => {
    const pauses = averagePauses([
      row("x", 0, "y", 0, [400, 600, 800, 1000, 500, 300]),
      row("x", 0, "y", 0, [200, 400, -1, 600, 700, -1]), // pair 3 and PLL skipped
    ]);
    expect(pauses).toEqual([
      { stage: "f2l1", avg: 300 },
      { stage: "f2l2", avg: 500 },
      { stage: "f2l3", avg: 800 },
      { stage: "f2l4", avg: 800 },
      { stage: "oll", avg: 600 },
      { stage: "pll", avg: 300 },
    ]);
    expect(averagePauses([])[0]).toEqual({ stage: "f2l1", avg: null });
  });
});
