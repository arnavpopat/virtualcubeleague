import { describe, expect, it } from "vitest";
import { type LogEntry, invertMove, parseAlg } from "@/engine";
import { analyze } from "@/engine/analysis";
import { caseLabel, drillHref } from "@/lib/analysis/labels";
import { gaps, reconstruction, rollingTps, stageIndexes } from "@/lib/analysis/moveLog";

// A scripted CFOP solve (as in tests/engine/analysis.test.ts): the scramble is the inverse of the
// whole solution, each segment completes its stage, 150 ms per move plus a pause per stage.
function fixture(segments: string[][], pauses: number[]) {
  const scramble = segments.flat().reverse().map(invertMove).join(" ");
  const log: LogEntry[] = [];
  let t = 0;
  segments.forEach((seg, k) => {
    t += pauses[k] ?? 0;
    for (const m of seg) {
      log.push({ m, t });
      t += 150;
    }
  });
  return { scramble, log };
}

const CROSS = parseAlg("F R D L");
const FR = parseAlg("U R U' R'");
const FL = parseAlg("U' L' U L");
const BL = parseAlg("U L U' L'");
const BR = parseAlg("U' R' U R");
const SUNE = parseAlg("R U R' U R U2 R'");
const TPERM = parseAlg("R U R' U' R' F R2 U' R' U' R U R' F'");

describe("stageIndexes", () => {
  it("puts every move in the stage the analysis counted it in", () => {
    const segs = [CROSS, FR, FL, BL, BR, SUNE, TPERM];
    const { scramble, log } = fixture(segs, [0, 400, 500, 600, 700, 800, 900]);
    const a = analyze(scramble, log);
    expect(stageIndexes(log, a.stages)).toEqual(segs.flatMap((seg, k) => seg.map(() => k)));
  });

  it("skipped stages get no moves; a rotation after a stage's last turn goes with the next", () => {
    // Two pairs at once (pair 2 has no moves), then a y rotation before pair 3.
    const segs = [CROSS, [...FR, ...FL], ["y", ...parseAlg("U' L' U L")]];
    const { log } = fixture(segs, [0, 0, 0]);
    const stages = [4, 8, 0, 5].map((moves, k) => ({ stage: (["cross", "f2l1", "f2l2", "f2l3"] as const)[k], moves, end_ms: 0, duration_ms: 0, tps: 0, pause_ms: 0 }));
    expect(stageIndexes(log, stages)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3]);
  });

  it("a cross already done: leading moves start in pair 1", () => {
    const log = [{ m: "U", t: 0 }, { m: "R", t: 10 }];
    const stages = [{ stage: "cross" as const, moves: 0, end_ms: 0, duration_ms: 0, tps: 0, pause_ms: 0 }, { stage: "f2l1" as const, moves: 2, end_ms: 10, duration_ms: 10, tps: 0, pause_ms: 0 }];
    expect(stageIndexes(log, stages)).toEqual([1, 1]);
  });
});

describe("gaps and rolling TPS", () => {
  const log = [{ m: "R", t: 0 }, { m: "U2", t: 200 }, { m: "R'", t: 900 }, { m: "x", t: 950 }, { m: "F", t: 2500 }];

  it("gaps are the time since the previous move", () => {
    expect(gaps(log)).toEqual([0, 200, 700, 50, 1550]);
  });

  it("counts QTM in the last second (rotations are free), sampled to the last move", () => {
    const pts = rollingTps(log, 1000, 100);
    const at = (t: number) => pts.find((p) => p.t === t)!.tps;
    expect(pts[0]).toEqual({ t: 0, tps: 1 });
    expect(at(200)).toBe(3);
    expect(at(900)).toBe(4);
    expect(at(1000)).toBe(3); // the R at 0 has left the window
    expect(at(2000)).toBe(0);
    expect(pts[pts.length - 1]).toEqual({ t: 2500, tps: 1 });
    expect(rollingTps([])).toEqual([]);
  });
});

describe("reconstruction", () => {
  it("one line per stage with stage comments, cases and times, then the totals", () => {
    const segs = [CROSS, FR, FL, BL, BR, SUNE, TPERM];
    const { scramble, log } = fixture(segs, [0, 0, 0, 0, 0, 0, 0]);
    const a = analyze(scramble, log);
    const text = reconstruction(scramble, log, a.stages, { oll: a.oll_case, pll: a.pll_case }, { timeMs: 7650, qtm: 53 });
    const lines = text.split("\n");
    expect(lines[0]).toBe(`Scramble: ${scramble}`);
    expect(lines[2]).toBe("F R D L // cross 0.45s");
    expect(lines[3]).toBe("U R U' R' // pair 1 0.60s");
    expect(lines[7]).toBe("R U R' U R U2 R' // OLL (OLL 27) 1.05s");
    expect(lines[8]).toMatch(/^R U R' U' .* F' \/\/ PLL \(T perm\) 2\.10s$/);
    expect(lines[10]).toBe("7.65, 53 QTM, 6.93 TPS");
  });

  it("marks skipped stages, and without stages is just the moves", () => {
    const stages = [
      { stage: "pll" as const, moves: 0, end_ms: 0, duration_ms: 0, tps: 0, pause_ms: 0 },
    ];
    expect(reconstruction("R", [], stages, { oll: null, pll: "skip" }, { timeMs: 0, qtm: 0 }).split("\n")[2]).toBe("// PLL skip");
    expect(reconstruction("R", [{ m: "R'", t: 0 }], null, { oll: null, pll: null }, { timeMs: 500, qtm: 1 }))
      .toBe("Scramble: R\n\nR'\n\n0.50, 1 QTM, 2.00 TPS");
  });
});

describe("labels", () => {
  it("names cases and links drills", () => {
    expect(caseLabel("OLL-27")).toBe("OLL 27");
    expect(caseLabel("PLL-T")).toBe("T perm");
    expect(caseLabel("skip")).toBe("skip");
    expect(caseLabel(null)).toBe("–");
    expect(drillHref("OLL-27")).toBe("/trainer/oll/drill?cases=OLL-27");
    expect(drillHref("PLL-Ua")).toBe("/trainer/pll/drill?cases=PLL-Ua");
    expect(drillHref("skip")).toBeNull();
    expect(drillHref("PLL-nope")).toBeNull();
  });
});
