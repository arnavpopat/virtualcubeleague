// Piece-level views of a sticker state, for analysis, recognition and the cross solver.
// Pure: no DOM, no imports outside src/engine. Everything compares stickers with the centers
// of their faces, so it works in any cube orientation (x / y / z rotations in a solve).
import { type CubeState, type Face, apply } from "./cube";
import { type Move, STICKER_POSITIONS } from "./moves";

/** Sticker indices of one piece (a corner has 3, an edge 2). */
export type Piece = readonly number[];

const faceOf = (sticker: number): Face => Math.floor(sticker / 9) as Face;
export const center = (face: Face): number => face * 9 + 4;
export const opposite = (face: Face): Face => ((face + 3) % 6) as Face;
export const FACES: readonly Face[] = [0, 1, 2, 3, 4, 5];

const byPosition = new Map<string, number[]>();
STICKER_POSITIONS.forEach((p, i) => {
  const k = p.join(",");
  byPosition.set(k, [...(byPosition.get(k) ?? []), i]);
});
/** The 8 corners and 12 edges as sticker-index groups. */
export const CORNERS: readonly Piece[] = [...byPosition.values()].filter((g) => g.length === 3);
export const EDGES: readonly Piece[] = [...byPosition.values()].filter((g) => g.length === 2);

/** Every sticker of the piece matches the center of the face it's on. */
export function pieceSolved(s: CubeState, piece: Piece): boolean {
  for (const i of piece) if (s[i] !== s[center(faceOf(i))]) return false;
  return true;
}

const touches = (piece: Piece, face: Face) => piece.some((i) => faceOf(i) === face);

/** The face position (0-5) whose center shows `color`. */
export function faceWithColor(s: CubeState, color: Face): Face {
  return FACES.find((f) => s[center(f)] === color)!;
}

/** The cross on the face position `face` (its 4 edges, matched to the adjacent centers). */
export function crossSolved(s: CubeState, face: Face): boolean {
  return EDGES.every((e) => !touches(e, face) || pieceSolved(s, e));
}

/** The 4 F2L slots of a cross face: a corner on that face and the middle edge beside it. */
export function slotsOf(face: Face): { corner: Piece; edge: Piece }[] {
  return CORNERS.filter((c) => touches(c, face)).map((corner) => {
    const sides = corner.map(faceOf).filter((f) => f !== face);
    const edge = EDGES.find((e) => sides.every((f) => touches(e, f)))!;
    return { corner, edge };
  });
}

/** How many of the cross face's slots are solved (corner and edge). */
export function slotsSolved(s: CubeState, face: Face): number {
  let n = 0;
  for (const { corner, edge } of slotsOf(face)) if (pieceSolved(s, corner) && pieceSolved(s, edge)) n++;
  return n;
}

/** Every sticker on the face position matches its center. */
export function faceUniform(s: CubeState, face: Face): boolean {
  const c = s[center(face)];
  for (let i = face * 9; i < face * 9 + 9; i++) if (s[i] !== c) return false;
  return true;
}

/** The 24 whole-cube orientations, as rotation sequences from the current one. */
export const ROTATIONS: readonly (readonly Move[])[] = (() => {
  const seen = new Map<string, Move[]>();
  const key = (s: CubeState) => [0, 1, 2, 3, 4, 5].map((f) => s[center(f as Face)]).join("");
  let frontier: [CubeState, Move[]][] = [[Uint8Array.from({ length: 54 }, (_, i) => faceOf(i)), []]];
  seen.set(key(frontier[0][0]), []);
  while (frontier.length) {
    const next: [CubeState, Move[]][] = [];
    for (const [s, seq] of frontier) {
      for (const r of ["x", "y", "z"]) {
        const t = apply(s, r);
        if (!seen.has(key(t))) {
          seen.set(key(t), [...seq, r]);
          next.push([t, [...seq, r]]);
        }
      }
    }
    frontier = next;
  }
  return [...seen.values()];
})();

/** Rotate the whole cube so `up` is on top (and `front` at the front, if given). */
export function orient(s: CubeState, up: Face, front?: Face): CubeState {
  for (const seq of ROTATIONS) {
    let t = s;
    for (const r of seq) t = apply(t, r);
    if (t[center(0)] === up && (front === undefined || t[center(2)] === front)) return t;
  }
  throw new Error("impossible orientation");
}
