// What it means to be in, and to solve, a case of each set (new_docs/SPEC_2.md § 3.1-3.2), for
// the case tests and for validating a player's own algorithm (POST /api/trainer/alg).
import { type CubeState, apply, applyAll, isSolved } from "../cube";
import { parseAlg } from "../moves";
import { CORNERS, EDGES, crossSolved, faceUniform, pieceSolved, slotsOf, slotsSolved } from "../pieces";
import { setupState } from "../recognize";
import type { Case } from "./types";

export type CaseSet = "oll" | "pll" | "f2l";

const FR = slotsOf(3).find((x) => x.corner.includes(26))!;
const pairSolved = (s: CubeState, x: { corner: readonly number[]; edge: readonly number[] }) => pieceSolved(s, x.corner) && pieceSolved(s, x.edge);
export const f2lDone = (s: CubeState) => crossSolved(s, 3) && slotsSolved(s, 3) === 4;
/** Solved, allowing a final U turn. */
export function solvedUpToAuf(s: CubeState): boolean {
  let t = s;
  for (let k = 0; k < 4; k++, t = apply(t, "U")) if (isSolved(t)) return true;
  return false;
}

/** The set's starting state: the case is on the cube and not yet solved. */
export function inCase(set: CaseSet, s: CubeState): boolean {
  if (set === "f2l") {
    const others = slotsOf(3).filter((x) => !x.corner.includes(26)).every((x) => pairSolved(s, x));
    return crossSolved(s, 3) && others && !pairSolved(s, FR);
  }
  if (!f2lDone(s)) return false;
  return set === "oll" ? !faceUniform(s, 0) : faceUniform(s, 0) && !solvedUpToAuf(s);
}

/** The set's goal: F2L slot in (f2l), top oriented with F2L intact (oll), solved up to AUF (pll). */
export function caseDone(set: CaseSet, s: CubeState): boolean {
  if (set === "f2l") return f2lDone(s);
  if (set === "oll") return f2lDone(s) && faceUniform(s, 0);
  return solvedUpToAuf(s);
}

/** Does `alg` (after some U turn) solve this case? Invalid notation is a no. */
export function algSolvesCase(set: CaseSet, c: Case, alg: string): boolean {
  let moves: string[];
  try {
    moves = parseAlg(alg);
  } catch {
    return false;
  }
  let s = setupState(c);
  for (let k = 0; k < 4; k++, s = apply(s, "U")) if (caseDone(set, applyAll(s, moves))) return true;
  return false;
}

/** Last-layer orientation counts (top color on U): edges and corners already oriented. */
export function topOrientation(s: CubeState): { edges: number; corners: number } {
  const up = s[4];
  return { edges: [1, 3, 5, 7].filter((i) => s[i] === up).length, corners: [0, 2, 6, 8].filter((i) => s[i] === up).length };
}

/** Last-layer pieces already in place (top layer only). */
export function topPermutation(s: CubeState): { corners: number; edges: number } {
  const top = (p: readonly number[]) => p.some((i) => i < 9);
  return {
    corners: CORNERS.filter((p) => top(p) && pieceSolved(s, p)).length,
    edges: EDGES.filter((p) => top(p) && pieceSolved(s, p)).length,
  };
}
