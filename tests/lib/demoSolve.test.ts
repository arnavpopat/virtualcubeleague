import { describe, expect, it } from "vitest";
import { DEMO_SCRAMBLES, demoSolve } from "@/app/_landing/demoSolve";
import { applyAll, applyScramble, isSolved, parseAlg } from "@/engine";

describe("landing demo solves", () => {
  it.each(DEMO_SCRAMBLES)("%s: valid, and the demo solve solves it in quarter turns", (scramble) => {
    const moves = parseAlg(scramble);
    expect(moves.length).toBeGreaterThanOrEqual(20);
    for (let i = 1; i < moves.length; i++) expect(moves[i][0]).not.toBe(moves[i - 1][0]); // no repeated face
    const steps = demoSolve(scramble);
    expect(steps.every((s) => !s.move.endsWith("2"))).toBe(true);
    expect(isSolved(applyAll(applyScramble(scramble), steps.map((s) => s.move)))).toBe(true);
  });

  it("paces turns with occasional longer pauses", () => {
    const delays = demoSolve(DEMO_SCRAMBLES[0]).map((s) => s.delay);
    expect(delays[0]).toBe(140);
    expect(delays.filter((d) => d > 140).length).toBeGreaterThan(3);
  });
});
