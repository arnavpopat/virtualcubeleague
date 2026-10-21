// Move notation, per-move sticker permutations, and move metrics.
// Pure: no DOM, no imports outside src/engine. See docs/CUBE_ENGINE.md § 1–2.

/** Canonical move token, e.g. "R", "R'", "U2", "r", "M'", "x2". */
export type Move = string;

type Vec = readonly [number, number, number];

// Sticker geometry. Coordinates: x → R, y → U, z → F; cubie coords in {-1, 0, 1}.
// Face order U R F D L B; sticker index = face * 9 + row * 3 + col, read as in
// docs/CUBE_ENGINE.md § 1 (U's top row touches B, D's top row touches F).
const STICKER_POS: Vec[] = [];
const STICKER_NORMAL: Vec[] = [];
for (let face = 0; face < 6; face++) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const a = col - 1; // left → right as seen on the face
      const b = 1 - row; // top → bottom as seen on the face
      switch (face) {
        case 0: STICKER_POS.push([a, 1, -b]); STICKER_NORMAL.push([0, 1, 0]); break; // U
        case 1: STICKER_POS.push([1, b, -a]); STICKER_NORMAL.push([1, 0, 0]); break; // R
        case 2: STICKER_POS.push([a, b, 1]); STICKER_NORMAL.push([0, 0, 1]); break; // F
        case 3: STICKER_POS.push([a, -1, b]); STICKER_NORMAL.push([0, -1, 0]); break; // D
        case 4: STICKER_POS.push([-1, b, a]); STICKER_NORMAL.push([-1, 0, 0]); break; // L
        default: STICKER_POS.push([-a, b, -1]); STICKER_NORMAL.push([0, 0, -1]); break; // B
      }
    }
  }
}

/** Cubie position (x → R, y → U, z → F, each in {-1, 0, 1}) and outward normal of each sticker. */
export const STICKER_POSITIONS: readonly Vec[] = STICKER_POS;
export const STICKER_NORMALS: readonly Vec[] = STICKER_NORMAL;

const stickerKey = (p: Vec, n: Vec): string => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
const STICKER_AT = new Map<string, number>(
  STICKER_POS.map((p, i) => [stickerKey(p, STICKER_NORMAL[i]), i]),
);

type LayerKind = "face" | "wide" | "slice" | "all";
interface BaseMove {
  axis: 0 | 1 | 2;
  sign: 1 | -1; // the move turns clockwise as seen from this end of the axis
  layers: LayerKind;
}

const BASE_MOVES: Record<string, BaseMove> = {
  U: { axis: 1, sign: 1, layers: "face" },
  D: { axis: 1, sign: -1, layers: "face" },
  R: { axis: 0, sign: 1, layers: "face" },
  L: { axis: 0, sign: -1, layers: "face" },
  F: { axis: 2, sign: 1, layers: "face" },
  B: { axis: 2, sign: -1, layers: "face" },
  u: { axis: 1, sign: 1, layers: "wide" },
  d: { axis: 1, sign: -1, layers: "wide" },
  r: { axis: 0, sign: 1, layers: "wide" },
  l: { axis: 0, sign: -1, layers: "wide" },
  f: { axis: 2, sign: 1, layers: "wide" },
  b: { axis: 2, sign: -1, layers: "wide" },
  M: { axis: 0, sign: -1, layers: "slice" }, // follows L
  E: { axis: 1, sign: -1, layers: "slice" }, // follows D
  S: { axis: 2, sign: 1, layers: "slice" }, // follows F
  x: { axis: 0, sign: 1, layers: "all" }, // follows R
  y: { axis: 1, sign: 1, layers: "all" }, // follows U
  z: { axis: 2, sign: 1, layers: "all" }, // follows F
};

const LAYER_DEPTHS: Record<LayerKind, readonly number[]> = {
  face: [1],
  wide: [0, 1],
  slice: [0],
  all: [-1, 0, 1],
};

function inLayer(depth: number, layers: LayerKind): boolean {
  if (layers === "face") return depth === 1;
  if (layers === "wide") return depth >= 0;
  if (layers === "slice") return depth === 0;
  return true;
}

// Clockwise quarter turn seen from the +axis end = rotation by -90° about it:
// v' = a(a·v) − a×v for a unit axis a.
function quarterTurn(v: Vec, a: Vec): Vec {
  const dot = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  const cx = a[1] * v[2] - a[2] * v[1];
  const cy = a[2] * v[0] - a[0] * v[2];
  const cz = a[0] * v[1] - a[1] * v[0];
  return [a[0] * dot - cx, a[1] * dot - cy, a[2] * dot - cz];
}

/** Permutation as `next[i] = prev[perm[i]]`. */
function quarterPerm(base: BaseMove): Uint8Array {
  const a: Vec = [
    base.axis === 0 ? base.sign : 0,
    base.axis === 1 ? base.sign : 0,
    base.axis === 2 ? base.sign : 0,
  ];
  const perm = new Uint8Array(54);
  for (let i = 0; i < 54; i++) perm[i] = i;
  for (let src = 0; src < 54; src++) {
    const p = STICKER_POS[src];
    if (!inLayer(base.sign * p[base.axis], base.layers)) continue;
    const dst = STICKER_AT.get(stickerKey(quarterTurn(p, a), quarterTurn(STICKER_NORMAL[src], a)));
    perm[dst as number] = src;
  }
  return perm;
}

const compose = (p: Uint8Array, q: Uint8Array): Uint8Array => {
  // apply p, then q
  const out = new Uint8Array(54);
  for (let i = 0; i < 54; i++) out[i] = p[q[i]];
  return out;
};

/**
 * For renderers: turn every cubie whose `sign * position[axis]` is in `depths`
 * by `turns` quarter turns, clockwise as seen from the `sign` end of the axis
 * (-1 = one quarter counter-clockwise).
 */
export interface MoveGeometry {
  axis: 0 | 1 | 2;
  sign: 1 | -1;
  depths: readonly number[];
  turns: 1 | 2 | -1;
}

const PERMS = new Map<Move, Uint8Array>();
const GEOMETRY = new Map<Move, MoveGeometry>();
const QTM = new Map<Move, number>();
const HTM = new Map<Move, number>();
for (const [name, base] of Object.entries(BASE_MOVES)) {
  const q = quarterPerm(base);
  const q2 = compose(q, q);
  PERMS.set(name, q);
  PERMS.set(`${name}2`, q2);
  PERMS.set(`${name}'`, compose(q2, q));
  // docs/CUBE_ENGINE.md § 2 metric rules: rotations 0; face/wide 1; slices 2 (two layers vs centers).
  // A double turn doubles QTM but not HTM.
  const turns = base.layers === "all" ? 0 : base.layers === "slice" ? 2 : 1;
  for (const suffix of ["", "'", "2"]) {
    QTM.set(name + suffix, suffix === "2" ? turns * 2 : turns);
    HTM.set(name + suffix, turns);
    GEOMETRY.set(name + suffix, {
      axis: base.axis,
      sign: base.sign,
      depths: LAYER_DEPTHS[base.layers],
      turns: suffix === "2" ? 2 : suffix === "'" ? -1 : 1,
    });
  }
}

/** Every canonical move token. */
export const ALL_MOVES: readonly Move[] = [...PERMS.keys()];

const TOKEN = /^(?:([URFDLB])w|([URFDLBurfdlbMESxyz]))(2'|2|')?$/;

/** Canonical form of one token: "Rw'" → "r'", "U2'" → "U2". Throws on anything else. */
export function normalizeMove(token: string): Move {
  const m = TOKEN.exec(token);
  if (!m) throw new Error(`invalid move: ${JSON.stringify(token)}`);
  const base = m[1] ? m[1].toLowerCase() : m[2];
  const suffix = m[3] === "2'" ? "2" : (m[3] ?? "");
  return base + suffix;
}

export function isMove(m: string): boolean {
  return PERMS.has(m);
}

/** "R U R' U'" → ["R", "U", "R'", "U'"]. Throws on any invalid token. */
export function parseAlg(alg: string): Move[] {
  const trimmed = alg.trim();
  return trimmed === "" ? [] : trimmed.split(/\s+/).map(normalizeMove);
}

/** The sticker permutation for a move (`next[i] = prev[perm[i]]`). Accepts non-canonical tokens. */
export function permOf(m: Move): Uint8Array {
  return PERMS.get(m) ?? (PERMS.get(normalizeMove(m)) as Uint8Array);
}

/** Quarter-turn metric: rotations 0, face/wide 1 per quarter, slices 2 per quarter. */
export function qtm(m: Move): 0 | 1 | 2 | 4 {
  return (QTM.get(m) ?? QTM.get(normalizeMove(m))) as 0 | 1 | 2 | 4;
}

/** Half-turn metric: rotations 0, face/wide 1, slices 2. */
export function htm(m: Move): 0 | 1 | 2 {
  return (HTM.get(m) ?? HTM.get(normalizeMove(m))) as 0 | 1 | 2;
}

export function moveGeometry(m: Move): MoveGeometry {
  return (GEOMETRY.get(m) ?? GEOMETRY.get(normalizeMove(m))) as MoveGeometry;
}

/** x, y, z (any suffix): reorients the whole cube without turning a layer. */
export function isRotation(m: Move): boolean {
  return moveGeometry(m).depths.length === 3;
}

/** The move that undoes `m`. */
export function invertMove(m: Move): Move {
  const c = normalizeMove(m);
  if (c.endsWith("2")) return c;
  return c.endsWith("'") ? c.slice(0, -1) : `${c}'`;
}
