// Optimal cross (new_docs/SPEC_2.md § 5.3): breadth-first search over the positions and
// orientations of the 4 cross edges (24·22·20·18 = 190,080 states), one table per cross color,
// built on first use. Face turns only, half-turn metric; an optimal cross is at most 8 moves.
// Expects the centers in their home positions (a scrambled cube, no rotations).
import { type CubeState, type Face } from "./cube";
import { type Move, permOf } from "./moves";
import { EDGES, FACES, center } from "./pieces";

export const FACE_MOVES: readonly Move[] = ["U", "R", "F", "D", "L", "B"].flatMap((f) => [f, `${f}'`, `${f}2`]);

/** The 24 edge stickers, and each one's index in that list (-1 for non-edge stickers). */
const EDGE_STICKERS = EDGES.flat();
const EDGE_INDEX = new Int8Array(54).fill(-1);
EDGE_STICKERS.forEach((s, i) => (EDGE_INDEX[s] = i));

/** Where each edge sticker goes under each face turn. */
const DEST: Uint8Array[] = FACE_MOVES.map((m) => {
  const p = permOf(m); // next[i] = prev[p[i]]: the sticker at p[i] moves to i
  const d = new Uint8Array(24);
  for (let i = 0; i < 54; i++) if (EDGE_INDEX[i] >= 0) d[EDGE_INDEX[p[i]]] = EDGE_INDEX[i];
  return d;
});

const SIZE = 24 ** 4;
const enc = (a: number, b: number, c: number, d: number) => ((a * 24 + b) * 24 + c) * 24 + d;
const UNSEEN = 255;

/** The cross color's 4 edge stickers (on its face), in a fixed order. */
const homes = (color: Face) => [1, 3, 5, 7].map((k) => color * 9 + k);

const tables = new Map<Face, Uint8Array>();

/** Distance-to-solved for every reachable cross state of one color (built once, ~ms). */
export function crossTable(color: Face): Uint8Array {
  const cached = tables.get(color);
  if (cached) return cached;
  const dist = new Uint8Array(SIZE).fill(UNSEEN);
  const h = homes(color).map((s) => EDGE_INDEX[s]);
  let frontier = [enc(h[0], h[1], h[2], h[3])];
  dist[frontier[0]] = 0;
  for (let depth = 0; frontier.length; depth++) {
    const next: number[] = [];
    for (const code of frontier) {
      const a = Math.floor(code / 13824);
      const b = Math.floor(code / 576) % 24;
      const c = Math.floor(code / 24) % 24;
      const d = code % 24;
      for (const t of DEST) {
        const n = enc(t[a], t[b], t[c], t[d]);
        if (dist[n] === UNSEEN) {
          dist[n] = depth + 1;
          next.push(n);
        }
      }
    }
    frontier = next;
  }
  tables.set(color, dist);
  return dist;
}

/** The current cross state of a color: where each of its 4 cross-colored stickers is. */
function crossCode(s: CubeState, color: Face): number {
  const at = homes(color).map((home) => {
    // The edge that belongs at `home`: the cross color plus the neighboring center's color.
    const partner = EDGES.find((e) => e.includes(home))!.find((i) => i !== home)!;
    const want = s[center(Math.floor(partner / 9) as Face)];
    const edge = EDGES.find((e) => e.some((i) => s[i] === color) && e.some((i) => s[i] === want))!;
    return EDGE_INDEX[edge.find((i) => s[i] === color)!];
  });
  return enc(at[0], at[1], at[2], at[3]);
}

export interface CrossSolution {
  face: Face;
  length: number;
  solution: Move[];
}

/** An optimal cross for one color (its center's face), by walking the distance table down. */
export function optimalCross(s: CubeState, color: Face): CrossSolution {
  const dist = crossTable(color);
  let code = crossCode(s, color);
  const solution: Move[] = [];
  while (dist[code] > 0) {
    const a = Math.floor(code / 13824);
    const b = Math.floor(code / 576) % 24;
    const c = Math.floor(code / 24) % 24;
    const d = code % 24;
    const k = DEST.findIndex((t) => dist[enc(t[a], t[b], t[c], t[d])] === dist[code] - 1);
    solution.push(FACE_MOVES[k]);
    const t = DEST[k];
    code = enc(t[a], t[b], t[c], t[d]);
  }
  return { face: color, length: solution.length, solution };
}

/** Color neutral: the best cross over all six colors (ties: the first face in URFDLB order). */
export function bestCross(s: CubeState): CrossSolution {
  return FACES.map((f) => optimalCross(s, f)).reduce((best, c) => (c.length < best.length ? c : best));
}
