// Case recognition (new_docs/SPEC_2.md § 5.2): OLL, PLL and F2L cases from a cube state. Each
// fingerprint is normalized over the 4 AUFs (PLL also over color relabeling), and the
// fingerprint → id tables are generated from the case files, so the trainer and the stats share
// one source of truth. Pure: no DOM, no imports outside src/engine.
import { type CubeState, type Face, apply, applyAll, solved } from "./cube";
import { invertMove, parseAlg } from "./moves";
import { CORNERS, EDGES, type Piece, center, faceUniform, orient } from "./pieces";
import type { Case } from "./cases/types";
import { F2L_CASES } from "./cases/f2l";
import { OLL_CASES } from "./cases/oll";
import { PLL_CASES } from "./cases/pll";

const AUFS = ["U", "U", "U", "U"] as const;

/** The setup state of a case: `setup`, or the inverse of its first algorithm, from solved. */
export function setupState(c: Case): CubeState {
  const moves = c.setup !== undefined ? parseAlg(c.setup) : parseAlg(c.algs[0]).reverse().map(invertMove);
  return applyAll(solved(), moves);
}

/** The smallest key over the 4 U turns of `s`. */
function minOverAuf(s: CubeState, key: (t: CubeState) => string): string {
  let best = key(s);
  let t = s;
  for (const u of AUFS.slice(1)) {
    t = apply(t, u);
    const k = key(t);
    if (k < best) best = k;
  }
  return best;
}

// Last-layer stickers: the U face and the top rows of F, L, B, R, each read toward the next face
// a U turn carries it to, so a U turn shifts the side sequence by 3.
const U_FACE = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const SIDE_ROW = [2, 4, 5, 1].flatMap((f) => [f * 9 + 2, f * 9 + 1, f * 9]);

/** OLL fingerprint (top color on U): which last-layer stickers show the top color. */
export function ollKey(s: CubeState): string {
  return minOverAuf(s, (t) => [...U_FACE, ...SIDE_ROW].map((i) => (t[i] === t[center(0)] ? "1" : "0")).join(""));
}

/** PLL fingerprint (top layer oriented): the side colors around the top, relabeled by first appearance. */
export function pllKey(s: CubeState): string {
  return minOverAuf(s, (t) => {
    const names = new Map<number, string>();
    return SIDE_ROW.map((i) => {
      if (!names.has(t[i])) names.set(t[i], "abcd"[names.size]);
      return names.get(t[i]);
    }).join("");
  });
}

const findPiece = (s: CubeState, pieces: readonly Piece[], colors: number[]) =>
  pieces.find((p) => colors.every((c) => p.some((i) => s[i] === c)))!;

/** F2L fingerprint (cross on D, target slot FR): where the FR pair's stickers are. */
export function f2lKey(s: CubeState): string {
  return minOverAuf(s, (t) => {
    const [d, f, r] = [t[center(3)], t[center(2)], t[center(1)]];
    const corner = findPiece(t, CORNERS, [d, f, r]);
    const edge = findPiece(t, EDGES, [f, r]);
    const at = (p: Piece, c: number) => String(p.find((i) => t[i] === c)).padStart(2, "0");
    return [at(corner, d), at(corner, f), at(corner, r), at(edge, f), at(edge, r)].join(".");
  });
}

const SOLVED_PLL = pllKey(solved());

function table(cases: readonly Case[], key: (s: CubeState) => string): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of cases) m.set(key(setupState(c)), c.id);
  return m;
}
let tables: { oll: Map<string, string>; pll: Map<string, string>; f2l: Map<string, string> } | null = null;
/** Fingerprint → case id, built from the case files on first use. */
export function caseTables() {
  tables ??= { oll: table(OLL_CASES, ollKey), pll: table(PLL_CASES, pllKey), f2l: table(F2L_CASES, f2lKey) };
  return tables;
}

/** The OLL case (`OLL-27`), `skip` if the top is already oriented, or null if it isn't an OLL state. */
export function recognizeOll(s: CubeState, top: Face): string | null {
  const t = orient(s, top);
  if (faceUniform(t, 0)) return "skip";
  return caseTables().oll.get(ollKey(t)) ?? null;
}

/** The PLL case (`PLL-T`), `skip` if only an AUF is left, or null if it isn't a PLL state. */
export function recognizePll(s: CubeState, top: Face): string | null {
  const t = orient(s, top);
  const k = pllKey(t);
  if (k === SOLVED_PLL) return "skip";
  return caseTables().pll.get(k) ?? null;
}

/**
 * The F2L case (`F2L-12`) of one slot, given the cross color and the slot's two side colors,
 * or null if the state isn't one of the 41 (e.g. the pair is already solved).
 */
export function recognizeF2l(s: CubeState, cross: Face, slot: readonly [Face, Face]): string | null {
  const up = ((cross + 3) % 6) as Face;
  let t = orient(s, up, slot[0]);
  if (t[center(1)] !== slot[1]) t = orient(s, up, slot[1]);
  return caseTables().f2l.get(f2lKey(t)) ?? null;
}
