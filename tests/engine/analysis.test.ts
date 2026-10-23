import { describe, expect, it } from "vitest";
import { type LogEntry, invertMove, parseAlg } from "@/engine";
import { STAGES, analyze } from "@/engine/analysis";

/**
 * A scripted CFOP solve. The scramble is the inverse of the whole solution, so each segment
 * completes exactly its stage. Every move takes 150 ms; each stage after the cross starts with a
 * recognition pause.
 */
function fixture(segments: string[][], pauses: number[], prefix: string[] = []) {
  const scramble = [...prefix, ...segments.flat()].reverse().map(invertMove).join(" ");
  const log: LogEntry[] = prefix.map((m) => ({ m, t: 0 }));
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

const CROSS = parseAlg("F R D L"); // with everything after it preserving the D cross
const FR = parseAlg("U R U' R'");
const FL = parseAlg("U' L' U L");
const BL = parseAlg("U L U' L'");
const BR = parseAlg("U' R' U R");
const SUNE = parseAlg("R U R' U R U2 R'"); // OLL 27
const TPERM = parseAlg("R U R' U' R' F R2 U' R' U' R U R' F'"); // PLL T

describe("analyze: a scripted CFOP solve", () => {
  const segs = [CROSS, FR, FL, BL, BR, SUNE, TPERM];
  const pauses = [0, 400, 500, 600, 700, 800, 900];
  const { scramble, log } = fixture(segs, pauses);
  const a = analyze(scramble, log);

  it("finds CFOP, the white-bottom cross (D) and the cases", () => {
    expect(a.method).toBe("cfop");
    expect(a.cross_face).toBe(3);
    expect(a.oll_case).toBe("OLL-27");
    expect(a.pll_case).toBe("PLL-T");
    expect(a.stages.map((s) => s.stage)).toEqual(STAGES);
  });

  it("exact splits: moves, durations, pauses, TPS", () => {
    // Expected values straight from the log: segment k is log[first..last].
    let first = 0;
    let prevEnd = 0;
    segs.forEach((seg, k) => {
      const last = first + seg.length - 1;
      const s = a.stages[k];
      const qtm = seg.reduce((n, m) => n + (m.endsWith("2") ? 2 : 1), 0);
      expect(s.moves).toBe(qtm);
      expect(s.end_ms).toBe(log[last].t);
      expect(s.pause_ms).toBe(log[first].t - prevEnd);
      expect(s.duration_ms).toBe(log[last].t - prevEnd);
      expect(s.tps).toBeCloseTo(qtm / ((log[last].t - prevEnd) / 1000), 6);
      prevEnd = log[last].t;
      first = last + 1;
    });
    expect(a.stages[3].pause_ms).toBe(600 + 150); // recognition gap before the third pair
  });
});

describe("analyze: skips, rotations and other methods", () => {
  it("OLL skip and PLL skip: zero-length stages, cases 'skip'", () => {
    const { scramble, log } = fixture([CROSS, FR, FL, BL, BR], [0, 300, 300, 300, 300]);
    const a = analyze(scramble, log);
    expect(a.method).toBe("cfop");
    expect(a.oll_case).toBe("skip");
    expect(a.pll_case).toBe("skip");
    const [oll, pll] = a.stages.slice(5);
    expect([oll.moves, oll.duration_ms, oll.pause_ms, oll.tps]).toEqual([0, 0, 0, 0]);
    expect([pll.moves, pll.duration_ms]).toEqual([0, 0]);
  });

  it("only a PLL skip", () => {
    const { log, scramble } = fixture([CROSS, FR, FL, BL, BR, SUNE], [0, 0, 0, 0, 0, 0]);
    const a = analyze(scramble, log);
    expect([a.oll_case, a.pll_case]).toEqual(["OLL-27", "skip"]);
  });

  it("the solver turns the cube over (x2) first: the cross is built on the old top color", () => {
    // The scramble leaves the cube upright: x2, then the inverse solution, then x2' (no net rotation).
    const solution = [CROSS, FR, FL, BL, BR, SUNE, TPERM].flat();
    const scramble = ["x2", ...[...solution].reverse().map(invertMove), "x2'"].join(" ");
    const log = ["x2", ...solution].map((m, i) => ({ m, t: i * 100 }));
    const a = analyze(scramble, log);
    expect(a.method).toBe("cfop");
    expect(a.cross_face).toBe(0); // upside down, the D position holds the original U color
    expect(a.oll_case).toBe("OLL-27");
    expect(a.pll_case).toBe("PLL-T");
  });

  it("cross already done by the scramble: a zero-move cross stage", () => {
    const { scramble, log } = fixture([FR, FL, BL, BR, SUNE, TPERM], [0, 0, 0, 0, 0, 0]);
    const a = analyze(scramble, log);
    expect(a.method).toBe("cfop");
    expect(a.stages[0]).toMatchObject({ stage: "cross", moves: 0, end_ms: 0, duration_ms: 0, pause_ms: 0 });
  });

  it("pairs back to back with no pause still split at the right moves", () => {
    const { scramble, log } = fixture([CROSS, [...FR, ...FL], BL, BR], [0, 0, 0, 0]);
    const a = analyze(scramble, log);
    expect(a.stages[1].end_ms).toBe(log[CROSS.length + FR.length - 1].t);
    expect(a.stages[2].end_ms).toBe(log[CROSS.length + FR.length + FL.length - 1].t);
  });

  it("turns after the cube is solved don't move the finish", () => {
    const { scramble, log } = fixture([CROSS, FR, FL, BL, BR, SUNE, TPERM], [0, 0, 0, 0, 0, 0, 0]);
    const finish = log[log.length - 1].t;
    const extra = [...log, { m: "U", t: finish + 500 }, { m: "U'", t: finish + 600 }];
    const a = analyze(scramble, extra);
    expect(a.method).toBe("cfop");
    expect(a.stages[6].end_ms).toBe(finish);
  });

  it("no cross before half the turns (Roux-like / random): other", () => {
    const random = parseAlg("R U2 F' L D' B2 R' U F2 L' D B' R2 U' F L2 D2 B R' U2");
    const log = random.map((m, i) => ({ m, t: i * 100 }));
    const scramble = [...random].reverse().map(invertMove).join(" ");
    const a = analyze(scramble, log);
    expect(a.method).toBe("other");
    expect(a.stages).toEqual([]);
    expect(a.oll_case).toBeNull();
  });

  it("a log that doesn't solve the cube: other", () => {
    const a = analyze("R U F", [{ m: "U", t: 0 }]);
    expect(a.method).toBe("other");
    expect(a.cross_face).toBeNull();
  });
});
