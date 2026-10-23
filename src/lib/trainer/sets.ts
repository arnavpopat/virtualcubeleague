// Trainer case sets (new_docs/SPEC_2.md § 3.1): what each set is, its cases, and when a drill of
// it is done. Done checks follow colors, not positions, so the player may turn the whole cube.
import { type CubeState, type Face, apply, htm, isRotation, isSolved, parseAlg, solved } from "@/engine";
import { F2L_CASES } from "@/engine/cases/f2l";
import { OLL_CASES } from "@/engine/cases/oll";
import { PLL_CASES } from "@/engine/cases/pll";
import type { Case } from "@/engine/cases/types";
import { crossSolved, faceUniform, faceWithColor, opposite, slotsSolved } from "@/engine/pieces";

export type CaseSetId = "f2l" | "oll" | "pll";
export type SetId = CaseSetId | "cross";

export const SETS: Record<SetId, { title: string; blurb: string; cases: readonly Case[] }> = {
  cross: { title: "Cross", blurb: "Solve just the cross from a full scramble, and compare your moves with the optimal cross.", cases: [] },
  f2l: { title: "F2L", blurb: "41 cases: pair up and insert into the front-right slot, from the cross and three slots solved.", cases: F2L_CASES },
  oll: { title: "OLL", blurb: "57 cases: orient the last layer with the first two layers solved.", cases: OLL_CASES },
  pll: { title: "PLL", blurb: "21 cases: permute the last layer to finish the cube.", cases: PLL_CASES },
};
export const CASE_SETS: readonly CaseSetId[] = ["f2l", "oll", "pll"];
export const isCaseSet = (s: string): s is CaseSetId => (CASE_SETS as readonly string[]).includes(s);

/**
 * Cases are practiced the usual CFOP way: white cross on the bottom, yellow last layer on top,
 * green in front (the solved cube turned over with z2), so diagrams match common charts.
 */
export const CROSS_COLOR: Face = 0; // white
const BASE = (() => {
  let s = solved();
  s = apply(s, "z2");
  return s;
})();

/** A case as the trainer shows it (white cross down): the setup applied to the turned-over cube. */
export function caseState(c: Case): CubeState {
  return applyMoves(BASE, setupMoves(c));
}

/** When a drill of this set is done (the white cross and everything the set needs). */
export function drillDone(set: CaseSetId, s: CubeState): boolean {
  if (set === "pll") return isSolved(s);
  const face = faceWithColor(s, CROSS_COLOR);
  const f2l = crossSolved(s, face) && slotsSolved(s, face) === 4;
  return set === "f2l" ? f2l : f2l && faceUniform(s, opposite(face));
}

/** Cross trainer: the cross of `color` is solved, wherever that color's face is. */
export function crossDone(s: CubeState, color: Face): boolean {
  return crossSolved(s, faceWithColor(s, color));
}

const turn = (s: CubeState, m: string, n: number) => {
  let t = s;
  for (let k = 0; k < n; k++) t = apply(t, m);
  return t;
};

/**
 * A drill's starting state (§ 3.3 v1): a random U turn, the case's setup, another random U turn;
 * F2L also gets a random y turn, so the pair shows up in any slot.
 */
export function drillState(set: CaseSetId, c: Case, random: () => number = Math.random): CubeState {
  const r4 = () => Math.floor(random() * 4);
  let s = turn(BASE, "U", r4());
  s = applyMoves(s, setupMoves(c));
  s = turn(s, "U", r4());
  return set === "f2l" ? turn(s, "y", r4()) : s;
}

function setupMoves(c: Case): string[] {
  // setupState() starts from solved; recover the moves the same way it does.
  return c.setup !== undefined ? parseAlg(c.setup) : [...parseAlg(c.algs[0])].reverse().map(invert);
}
const invert = (m: string) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`);
function applyMoves(s: CubeState, moves: readonly string[]): CubeState {
  let t = s;
  for (const m of moves) t = apply(t, m);
  return t;
}

/**
 * Moves in the half-turn metric, the way the optimal cross counts them: consecutive turns of the
 * same layer merge (keyboard D D is one D2; R R' cancels), rotations are free, slices count 2.
 */
export function htmCount(moves: readonly string[]): number {
  let total = 0;
  let base = "";
  let quarters = 0;
  const flush = () => {
    if (base && quarters % 4 !== 0) total += htm(base);
    base = "";
    quarters = 0;
  };
  for (const m of moves) {
    if (isRotation(m)) continue;
    const b = m[0];
    if (b !== base) flush();
    base = b;
    quarters += m.endsWith("2") ? 2 : m.endsWith("'") ? 3 : 1;
  }
  flush();
  return total;
}

/** Cases in random order, without repeats until the pool is used up, then a fresh round. */
export class Pool<T> {
  private queue: T[] = [];
  constructor(private readonly items: readonly T[], private readonly random: () => number = Math.random) {}
  next(): T {
    if (!this.queue.length) {
      this.queue = [...this.items];
      for (let i = this.queue.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]];
      }
    }
    return this.queue.pop()!;
  }
}

