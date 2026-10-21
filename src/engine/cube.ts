// Cube state: 54 stickers holding face ids. See docs/CUBE_ENGINE.md § 1.
import { type Move, permOf } from "./moves";

export type Face = 0 | 1 | 2 | 3 | 4 | 5;
/** Length 54, values are Face ids (U=0 R=1 F=2 D=3 L=4 B=5). */
export type CubeState = Uint8Array;

export const FACE_LETTERS = "URFDLB";

export function solved(): CubeState {
  const s = new Uint8Array(54);
  for (let f = 0; f < 6; f++) s.fill(f, f * 9, f * 9 + 9);
  return s;
}

/** Every face is one color, in any orientation. 54-byte scan with early exit. */
export function isSolved(s: CubeState): boolean {
  for (let f = 0; f < 54; f += 9) {
    const c = s[f];
    for (let i = f + 1; i < f + 9; i++) if (s[i] !== c) return false;
  }
  return true;
}

/** Pure: returns a new state. Used by server verification and tests. */
export function apply(s: CubeState, m: Move): CubeState {
  const p = permOf(m);
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[i] = s[p[i]];
  return out;
}

export function applyAll(s: CubeState, ms: readonly Move[]): CubeState {
  let out = s;
  for (const m of ms) out = apply(out, m);
  return out === s ? s.slice() : out;
}

/** Client hot path: mutates `s`, uses `scratch` (length 54), allocates nothing. */
export function applyInPlace(s: CubeState, m: Move, scratch: Uint8Array): void {
  const p = permOf(m);
  for (let i = 0; i < 54; i++) scratch[i] = s[p[i]];
  s.set(scratch);
}

/** 54-char facelet string in URFDLB order, e.g. "UUUUUUUUURRR…". */
export function toFacelets(s: CubeState): string {
  let out = "";
  for (let i = 0; i < 54; i++) out += FACE_LETTERS[s[i]];
  return out;
}

export function fromFacelets(str: string): CubeState {
  if (!/^[URFDLB]{54}$/.test(str)) throw new Error("facelets must be 54 chars of URFDLB");
  const s = new Uint8Array(54);
  for (let i = 0; i < 54; i++) s[i] = FACE_LETTERS.indexOf(str[i]);
  return s;
}
