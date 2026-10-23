import { describe, expect, it } from "vitest";
import { invertMove, parseAlg } from "@/engine";
import { analysisRow } from "@/lib/analysis/row";

// A scripted CFOP solve (as in tests/engine/analysis.test.ts): each segment finishes one stage.
const SEGS = ["F R D L", "U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R", "R U R' U R U2 R'", "R U R' U' R' F R2 U' R' U' R U R' F'"]
  .map(parseAlg);

describe("analysisRow", () => {
  it("CFOP: stage durations summed for the aggregate columns", () => {
    const moves = SEGS.flat();
    const scramble = [...moves].reverse().map(invertMove).join(" ");
    const log = moves.map((m, i) => ({ m, t: i * 100 }));
    const r = analysisRow("s1", "u1", scramble, log);
    expect(r).toMatchObject({ solve_id: "s1", user_id: "u1", method: "cfop", cross_face: 3, oll_case: "OLL-27", pll_case: "PLL-T" });
    const stages = r.stages as { stage: string; duration_ms: number }[];
    const sum = (names: string[]) => stages.filter((s) => names.includes(s.stage)).reduce((n, s) => n + s.duration_ms, 0);
    expect(r.cross_ms).toBe(sum(["cross"]));
    expect(r.f2l_ms).toBe(sum(["f2l1", "f2l2", "f2l3", "f2l4"]));
    expect([r.oll_ms, r.pll_ms]).toEqual([sum(["oll"]), sum(["pll"])]);
    expect(r.cross_ms! + r.f2l_ms! + r.oll_ms! + r.pll_ms!).toBe(log[log.length - 1].t);
  });

  it("fractional timestamps (real logs) give whole-ms columns", () => {
    const moves = SEGS.flat();
    const scramble = [...moves].reverse().map(invertMove).join(" ");
    const r = analysisRow("s3", "u1", scramble, moves.map((m, i) => ({ m, t: i * 100.37 })));
    for (const v of [r.cross_ms, r.f2l_ms, r.oll_ms, r.pll_ms]) expect(Number.isInteger(v)).toBe(true);
  });

  it("not CFOP: no stages, no split columns", () => {
    const r = analysisRow("s2", "u1", "R U F", [{ m: "U", t: 0 }]);
    expect(r).toMatchObject({ method: "other", stages: [], cross_ms: null, f2l_ms: null, oll_ms: null, pll_ms: null });
  });
});
