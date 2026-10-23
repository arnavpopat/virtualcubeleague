import { describe, expect, it } from "vitest";
import { applyAll, applyScramble, solved } from "@/engine";
import { FACE_MOVES, bestCross, crossTable, optimalCross } from "@/engine/crossSolver";
import { crossSolved } from "@/engine/pieces";

describe("cross solver tables", () => {
  it("190,080 reachable states, at most 8 moves, with the known depth distribution", () => {
    const t = crossTable(3);
    const hist = new Array(9).fill(0);
    let reached = 0;
    for (const d of t) if (d !== 255) { reached++; hist[d]++; }
    expect(reached).toBe(190_080);
    // Optimal-cross distribution (HTM), a published result:
    expect(hist).toEqual([1, 15, 158, 1394, 9809, 46381, 97254, 34966, 102]);
  });
  it("tables are cached per color", () => {
    expect(crossTable(0)).toBe(crossTable(0));
  });
});

describe("optimalCross", () => {
  it("solved cube: no moves", () => {
    expect(optimalCross(solved(), 3)).toEqual({ face: 3, length: 0, solution: [] });
  });

  it("undoes a few cross-breaking moves exactly", () => {
    const s = applyAll(solved(), ["F", "R'", "D2"]);
    const c = optimalCross(s, 3);
    expect(c.length).toBe(3);
    expect(crossSolved(applyAll(s, c.solution), 3)).toBe(true);
  });

  it("matches brute force on random short scrambles (exact optimal length)", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Brute force: shortest sequence of face turns that solves the D cross, up to depth 4.
    const brute = (s: Uint8Array): number => {
      let frontier = [s];
      for (let d = 0; d <= 4; d++) {
        if (frontier.some((x) => crossSolved(x, 3))) return d;
        frontier = frontier.flatMap((x) => FACE_MOVES.map((m) => applyAll(x, [m])));
      }
      return 99;
    };
    for (let k = 0; k < 6; k++) {
      const moves = Array.from({ length: 3 }, () => FACE_MOVES[Math.floor(rnd() * 18)]);
      const s = applyAll(solved(), moves);
      const c = optimalCross(s, 3);
      expect(c.length).toBe(brute(s));
      expect(crossSolved(applyAll(s, c.solution), 3)).toBe(true);
    }
  });

  it("every color on a real scramble: at most 8, and the solution solves that cross", () => {
    const s = applyScramble("D2 F2 U' R2 U2 F2 L2 D' B2 U' F' L' R2 U B D' L2 B' R F'");
    for (const color of [0, 1, 2, 3, 4, 5] as const) {
      const c = optimalCross(s, color);
      expect(c.length).toBeLessThanOrEqual(8);
      expect(crossSolved(applyAll(s, c.solution), color)).toBe(true);
    }
  });

  it("color neutral picks the shortest", () => {
    const s = applyScramble("D2 F2 U' R2 U2 F2 L2 D' B2 U' F' L' R2 U B D' L2 B' R F'");
    const best = bestCross(s);
    for (const color of [0, 1, 2, 3, 4, 5] as const) expect(best.length).toBeLessThanOrEqual(optimalCross(s, color).length);
  });
});
