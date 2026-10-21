import { describe, expect, it } from "vitest";
import { applyScramble, invertMove, isSolved, parseAlg, toFacelets } from "@/engine";
import { countAt, duration, stateAfter } from "@/lib/replay/timeline";

const scramble = "R U F' D2 L";
const solution = parseAlg(scramble).reverse().map(invertMove);
// inspection rotation at t=0, then the solution 100ms apart
const log = [{ m: "y", t: 0 }, { m: "y'", t: 0 }, ...solution.map((m, i) => ({ m, t: i * 100 }))];

describe("replay timeline", () => {
  it("counts moves at or before a time", () => {
    expect(countAt(log, -1)).toBe(0);
    expect(countAt(log, 0)).toBe(3); // both rotations + first turn
    expect(countAt(log, 99)).toBe(3);
    expect(countAt(log, 100)).toBe(4);
    expect(countAt(log, 1e9)).toBe(log.length);
    expect(countAt([], 5)).toBe(0);
  });

  it("rebuilds the state at any point and ends solved", () => {
    const start = applyScramble(scramble);
    expect(toFacelets(stateAfter(start, log, 0))).toBe(toFacelets(start));
    expect(isSolved(stateAfter(start, log, log.length))).toBe(true);
    expect(isSolved(stateAfter(start, log, log.length - 1))).toBe(false);
    expect(toFacelets(start)).toBe(toFacelets(applyScramble(scramble))); // input untouched
  });

  it("duration is the longest log", () => {
    expect(duration([log, [{ m: "R", t: 0 }, { m: "R'", t: 1234 }]])).toBe(1234);
    expect(duration([[], log])).toBe((solution.length - 1) * 100);
    expect(duration([])).toBe(0);
  });
});
