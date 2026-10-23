import { describe, expect, it } from "vitest";
import { apply, applyAll, parseAlg, solved } from "@/engine";
import { Pool, SETS, caseState, crossDone, drillDone, drillState, htmCount } from "@/lib/trainer/sets";

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };
const turns = (s: Uint8Array, m: string, n: number) => { let t = s; for (let k = 0; k < n; k++) t = apply(t, m); return t; };

describe("drillState", () => {
  it.each(["f2l", "oll", "pll"] as const)("%s: every case's drill is solvable by its alg with AUFs, and not already done", (set) => {
    let seed = 3;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const c of SETS[set].cases) {
      const s = drillState(set, c, rnd);
      expect(drillDone(set, s)).toBe(false);
      // Undo the random y (F2L) and find the pre-AUF the alg needs.
      let ok = false;
      for (let y = 0; y < 4 && !ok; y++) for (let u = 0; u < 4 && !ok; u++) {
        ok = drillDone(set, applyAll(turns(turns(s, "y", y), "U", u), parseAlg(c.algs[0])));
      }
      expect(ok, c.id).toBe(true);
    }
  });

  it("random AUFs and slot rotations come from the random source", () => {
    const c = SETS.oll.cases[26];
    const a = drillState("oll", c, seq(0, 0));
    const b = drillState("oll", c, seq(0.3, 0));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe("done checks follow colors", () => {
  it("drillDone: whole-cube turns don't matter", () => {
    const s = applyAll(solved(), ["x2", "y"]);
    expect(caseState(SETS.oll.cases[26])[4]).toBe(3); // yellow on top in the trainer's view
    expect(drillDone("f2l", s)).toBe(true);
    expect(drillDone("oll", s)).toBe(true);
    expect(drillDone("pll", s)).toBe(true);
    expect(drillDone("oll", applyAll(solved(), parseAlg("R U R' U R U2 R'")))).toBe(false);
  });
  it("crossDone: the cross of a color, wherever its face is", () => {
    expect(crossDone(applyAll(solved(), ["z"]), 3)).toBe(true);
    expect(crossDone(applyAll(solved(), ["F"]), 3)).toBe(false);
  });
});

describe("Pool", () => {
  it("every item once per round, then a fresh round", () => {
    const p = new Pool([1, 2, 3, 4], seq(0.9, 0.1, 0.5));
    const round = [p.next(), p.next(), p.next(), p.next()];
    expect([...round].sort()).toEqual([1, 2, 3, 4]);
    const next = [p.next(), p.next(), p.next(), p.next()];
    expect([...next].sort()).toEqual([1, 2, 3, 4]);
  });
});

describe("htmCount (keyboard moves, counted like the optimal cross)", () => {
  it("merges consecutive turns of a layer; rotations are free; slices count 2", () => {
    expect(htmCount(["D", "D"])).toBe(1); // a keyboard D2
    expect(htmCount(["R", "R'"])).toBe(0);
    expect(htmCount(["R", "R", "R"])).toBe(1); // R'
    expect(htmCount(["F", "x", "R2", "U", "U", "U", "U"])).toBe(2);
    expect(htmCount(["M", "M"])).toBe(2);
    expect(htmCount(["R", "U", "R"])).toBe(3);
  });
});
