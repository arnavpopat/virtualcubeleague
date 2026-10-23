// Every trainer / recognition case is machine-verified (new_docs/SPEC_2.md § 3.2):
// 1. its setup state is a start state of its set, not a solved one;
// 2. every listed algorithm solves it (after some pre-AUF);
// 3. recognition maps the setup state to its id under every pre-AUF (PLL: and post-AUF);
// 4. ids are unique and recognition is a bijection: 57 OLL, 21 PLL, 41 F2L.
import { describe, expect, it } from "vitest";
import { type CubeState, apply, applyAll, parseAlg, solved } from "@/engine";
import { F2L_CASES } from "@/engine/cases/f2l";
import { OLL_CASES } from "@/engine/cases/oll";
import { PLL_CASES } from "@/engine/cases/pll";
import type { Case } from "@/engine/cases/types";
import { type CaseSet, algSolvesCase, caseDone, inCase, solvedUpToAuf, topOrientation, topPermutation } from "@/engine/cases/verify";
import { caseTables, f2lKey, ollKey, pllKey, recognizeF2l, recognizeOll, recognizePll, setupState } from "@/engine/recognize";
import { orient } from "@/engine/pieces";

const turns = (s: CubeState, n: number) => { let t = s; for (let k = 0; k < n; k++) t = apply(t, "U"); return t; };
const SETS: [CaseSet, readonly Case[], number][] = [["oll", OLL_CASES, 57], ["pll", PLL_CASES, 21], ["f2l", F2L_CASES, 41]];

describe.each(SETS)("%s cases", (set, cases, count) => {
  it(`${count} cases, unique ids, standard names`, () => {
    expect(cases).toHaveLength(count);
    expect(new Set(cases.map((c) => c.id)).size).toBe(count);
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s: setup is a start state; every alg solves it; recognized", (_id, c) => {
    const s = setupState(c);
    expect(inCase(set, s)).toBe(true);
    expect(caseDone(set, s)).toBe(false);
    for (const alg of c.algs) expect(algSolvesCase(set, c, alg)).toBe(true);
    for (let pre = 0; pre < 4; pre++) {
      if (set === "oll") expect(recognizeOll(turns(s, pre), 0)).toBe(c.id);
      if (set === "f2l") expect(recognizeF2l(turns(s, pre), 3, [2, 1])).toBe(c.id);
      if (set === "pll") {
        // post-AUF: turn the top layer; pre-AUF: look at it from another side (y).
        for (let y = 0; y < 4; y++) {
          let t = turns(s, pre);
          for (let k = 0; k < y; k++) t = apply(t, "y");
          expect(recognizePll(t, 0)).toBe(c.id);
        }
      }
    }
  });

  it("recognition is a bijection (one fingerprint per case)", () => {
    const t = caseTables()[set];
    expect(t.size).toBe(count);
    expect(new Set(t.values()).size).toBe(count);
  });
});

describe("case data matches the standard groups", () => {
  const o = (n: number) => topOrientation(setupState(OLL_CASES[n - 1]));
  it("dot cases have no edges oriented", () => {
    for (const n of [1, 2, 3, 4, 17, 18, 19, 20]) expect(o(n).edges).toBe(0);
  });
  it("cross cases (21-27) have all edges oriented; Sune/Antisune one corner, H/Pi none, U/T/L two", () => {
    for (const n of [21, 22, 23, 24, 25, 26, 27]) expect(o(n).edges).toBe(4);
    expect([21, 22, 23, 24, 25, 26, 27].map((n) => o(n).corners)).toEqual([0, 0, 2, 2, 2, 1, 1]);
  });
  it("20, 28 and 57 have all corners oriented; line shapes two edges", () => {
    for (const n of [20, 28, 57]) expect(o(n).corners).toBe(4);
    for (const n of [51, 52, 55, 56, 57]) expect(o(n).edges).toBe(2);
  });
  it("U, H and Z perms move edges only; A and E perms corners only", () => {
    // Best over the 4 top-layer turns: some algs leave the layer a quarter turn off.
    const p = (id: string) => {
      const s0 = setupState(PLL_CASES.find((c) => c.id === id)!);
      const all = [0, 1, 2, 3].map((n) => topPermutation(turns(s0, n)));
      return { corners: Math.max(...all.map((x) => x.corners)), edges: Math.max(...all.map((x) => x.edges)) };
    };
    for (const id of ["PLL-Ua", "PLL-Ub", "PLL-H", "PLL-Z"]) expect(p(id).corners).toBe(4);
    for (const id of ["PLL-Aa", "PLL-Ab", "PLL-E"]) expect(p(id).edges).toBe(4);
  });
  it("F2L groups: 1-24 both on top, 25-30 corner in slot, 31-36 edge in slot, 37-41 both in slot", () => {
    const where = (c: Case) => {
      const s = setupState(c);
      const TOP = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47]);
      const at = f2lKey(s).split(".").map(Number); // corner d, f, r stickers, then edge f, r
      const cornerTop = at.slice(0, 3).some((x) => TOP.has(x));
      const edgeTop = at.slice(3).some((x) => TOP.has(x));
      return `${cornerTop ? "top" : "slot"}/${edgeTop ? "top" : "slot"}`;
    };
    F2L_CASES.forEach((c, i) => {
      const n = i + 1;
      const want = n <= 24 ? "top/top" : n <= 30 ? "slot/top" : n <= 36 ? "top/slot" : "slot/slot";
      expect(`${c.id} ${where(c)}`).toBe(`${c.id} ${want}`);
    });
  });
});

describe("recognition edge cases", () => {
  it("skips: oriented top is an OLL skip; solved-up-to-AUF is a PLL skip", () => {
    expect(recognizeOll(solved(), 0)).toBe("skip");
    expect(recognizePll(apply(solved(), "U"), 0)).toBe("skip");
    expect(solvedUpToAuf(apply(solved(), "U2"))).toBe(true);
  });
  it("not a case of the set: null", () => {
    const scrambled = applyAll(solved(), parseAlg("R U F D L B"));
    expect(recognizeOll(scrambled, 0)).toBeNull();
    expect(recognizePll(scrambled, 0)).toBeNull();
    expect(recognizeF2l(solved(), 3, [2, 1])).toBeNull(); // pair already solved
    expect(inCase("oll", scrambled)).toBe(false);
  });
  it("works in any orientation: top color given, cube rotated", () => {
    const sune = setupState(OLL_CASES[26]);
    expect(recognizeOll(applyAll(sune, ["x2"]), 0)).toBe("OLL-27");
    expect(recognizeOll(applyAll(sune, ["z", "y"]), 0)).toBe("OLL-27");
    const t = setupState(PLL_CASES.find((c) => c.id === "PLL-T")!);
    expect(recognizePll(applyAll(t, ["z'"]), 0)).toBe("PLL-T");
  });
  it("F2L for another slot: name it by its side colors", () => {
    const c = F2L_CASES[3]; // F2L-4 set up in the front-right slot, then viewed from the left (y')
    const s = applyAll(setupState(c), ["y'"]);
    expect(recognizeF2l(s, 3, [2, 1])).toBe("F2L-4");
    expect(recognizeF2l(s, 3, [1, 2])).toBe("F2L-4"); // either order of the two colors
  });
  it("algSolvesCase: wrong or invalid algorithms are rejected", () => {
    const c = OLL_CASES[26];
    expect(algSolvesCase("oll", c, "R U2 R' U' R U' R'")).toBe(false); // that's Antisune
    expect(algSolvesCase("oll", c, "R U Q")).toBe(false);
    expect(algSolvesCase("oll", { ...c, setup: "R U2 R' U' R U' R'" }, "R U R' U R U2 R'")).toBe(true);
  });
  it("orient refuses an impossible orientation", () => {
    expect(() => orient(solved(), 0, 3)).toThrow();
  });
  it("keys are stable strings", () => {
    expect(ollKey(solved())).toMatch(/^[01]{21}$/);
    expect(pllKey(solved())).toBe("aaabbbcccddd");
  });
});
