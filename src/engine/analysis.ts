// CFOP breakdown of a solve (new_docs/SPEC_2.md § 2.3, § 5.1): stage splits, recognition pauses,
// the cross color and the OLL / PLL cases, from the scramble and the move log. Replays the log
// and checks each stage after every move. Everything compares stickers with centers, so x / y / z
// rotations mid-solve are fine. Pure: no DOM, no imports outside src/engine.
import { type CubeState, type Face, apply, isSolved } from "./cube";
import type { MoveLog } from "./log";
import { isRotation, qtm } from "./moves";
import { crossSolved, faceUniform, faceWithColor, opposite, slotsSolved, FACES, center } from "./pieces";
import { recognizeOll, recognizePll } from "./recognize";
import { applyScramble } from "./scramble";

export type Stage = "cross" | "f2l1" | "f2l2" | "f2l3" | "f2l4" | "oll" | "pll";
export const STAGES: readonly Stage[] = ["cross", "f2l1", "f2l2", "f2l3", "f2l4", "oll", "pll"];

export interface StageSplit {
  stage: Stage;
  /** When the stage finished (ms since the first move's timestamp origin). */
  end_ms: number;
  /** Since the previous stage finished, pause included. */
  duration_ms: number;
  /** Quarter-turn metric. */
  moves: number;
  tps: number;
  /** Recognition pause: from the previous stage finishing to this stage's first move. */
  pause_ms: number;
}

export interface SolveAnalysis {
  method: "cfop" | "other";
  /** The cross color (a face id), or null if no cross was found. */
  cross_face: Face | null;
  /** Empty for `other`. */
  stages: StageSplit[];
  /** `OLL-27`, `skip`, or null. */
  oll_case: string | null;
  /** `PLL-T`, `skip`, or null. */
  pll_case: string | null;
}

const OTHER = (cross: Face | null): SolveAnalysis => ({ method: "other", cross_face: cross, stages: [], oll_case: null, pll_case: null });

/**
 * `method: "other"` when the log doesn't solve the cube, or no cross is complete before half
 * the turns (Roux, ZZ-style blockbuilding, random play). CFOP only in v1.
 */
export function analyze(scramble: string, log: MoveLog): SolveAnalysis {
  let s: CubeState = applyScramble(scramble);
  // ends[k]: index of the move that completed stage k (-1: already done before the first move)
  const ends: number[] = [];
  let cross: Face | null = null;
  let f2lSnap: CubeState | null = null;
  let ollSnap: CubeState | null = null;

  const check = (i: number) => {
    if (cross === null) {
      const f = FACES.find((x) => crossSolved(s, x));
      if (f === undefined) return;
      cross = s[center(f)] as Face;
      ends.push(i);
    }
    const face = faceWithColor(s, cross);
    const pairs = crossSolved(s, face) ? slotsSolved(s, face) : 0;
    while (ends.length < 5 && pairs >= ends.length) ends.push(i); // f2l1..f2l4, possibly several at once
    if (ends.length === 5 && !f2lSnap) f2lSnap = s;
    if (ends.length === 5 && pairs === 4 && faceUniform(s, opposite(face))) {
      ends.push(i);
      ollSnap = s;
    }
    if (ends.length === 6 && isSolved(s)) ends.push(i);
  };

  check(-1);
  for (let i = 0; i < log.length; i++) {
    s = apply(s, log[i].m);
    if (ends.length < 7) check(i);
  }
  const turns = log.filter((e) => !isRotation(e.m)).length;
  const crossTurns = log.slice(0, ends[0] + 1).filter((e) => !isRotation(e.m)).length;
  if (ends.length < 7 || crossTurns > turns / 2) return OTHER(cross);

  const stages: StageSplit[] = [];
  let prevIdx = -1;
  let prevEnd = 0;
  STAGES.forEach((stage, k) => {
    const end = ends[k];
    const slice = log.slice(prevIdx + 1, end + 1);
    const end_ms = end >= 0 ? log[end].t : 0;
    const moves = slice.reduce((n, e) => n + qtm(e.m), 0);
    const duration_ms = Math.max(0, end_ms - prevEnd);
    stages.push({
      stage,
      end_ms,
      duration_ms,
      moves,
      tps: duration_ms > 0 ? moves / (duration_ms / 1000) : 0,
      pause_ms: slice.length ? Math.max(0, slice[0].t - prevEnd) : 0,
    });
    prevIdx = Math.max(prevIdx, end);
    prevEnd = end_ms;
  });
  const top = opposite(cross!);
  return {
    method: "cfop",
    cross_face: cross,
    stages,
    oll_case: recognizeOll(f2lSnap!, top),
    pll_case: recognizePll(ollSnap!, top),
  };
}
