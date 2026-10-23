// A case drawn from the engine state (new_docs/SPEC_2.md § 3.6): the last layer from above
// (OLL / PLL; OLL shows only which stickers face up) or the U, F and R faces (F2L).
import type { CubeState } from "@/engine";
import { STICKER_NORMALS, STICKER_POSITIONS } from "@/engine";
import { CORNERS, EDGES } from "@/engine/pieces";

interface Props {
  state: CubeState;
  colors: readonly string[];
  view: "top" | "iso";
  /** OLL: gray everything that isn't the top color. */
  orientationOnly?: boolean;
  /** F2L: gray the last-layer pieces, leaving the pair and the first two layers. */
  pairOnly?: boolean;
  size?: number;
  label: string;
}

const GRAY = "var(--line-strong)";

/** F2L: every last-layer piece (any piece with the top color), wherever it is, so only the pair
 * and the solved first two layers stay in color. */
function hiddenTopStickers(s: CubeState): Set<number> {
  const top = s[4];
  const hidden = new Set<number>();
  for (const p of [...CORNERS, ...EDGES]) if (p.some((i) => s[i] === top)) p.forEach((i) => hidden.add(i));
  return hidden;
}

export function CaseDiagram({ state, colors, view, orientationOnly = false, pairOnly = false, size = 96, label }: Props) {
  const hidden = pairOnly ? hiddenTopStickers(state) : null;
  const fill = (i: number) => ((orientationOnly && state[i] !== state[4]) || hidden?.has(i) ? GRAY : colors[state[i]]);
  return view === "top" ? <Top fill={fill} size={size} label={label} /> : <Iso fill={fill} size={size} label={label} />;
}

/** U face (3x3) with the top rows of B (above), L (left), R (right), F (below). */
function Top({ fill, size, label }: { fill: (i: number) => string; size: number; label: string }) {
  const cells: { x: number; y: number; w: number; h: number; i: number }[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push({ x: 1 + c * 3, y: 1 + r * 3, w: 3, h: 3, i: r * 3 + c });
  for (let k = 0; k < 3; k++) {
    cells.push({ x: 1 + k * 3, y: 0, w: 3, h: 1, i: 45 + (2 - k) }); // B row 0, seen from above
    cells.push({ x: 1 + k * 3, y: 10, w: 3, h: 1, i: 18 + k }); // F row 0
    cells.push({ x: 0, y: 1 + k * 3, w: 1, h: 3, i: 36 + k }); // L row 0 (back to front)
    cells.push({ x: 10, y: 1 + k * 3, w: 1, h: 3, i: 9 + (2 - k) }); // R row 0 (back to front)
  }
  return (
    <svg viewBox="-0.2 -0.2 11.4 11.4" width={size} height={size} role="img" aria-label={label}>
      {cells.map((c) => (
        <rect key={c.i} x={c.x + 0.1} y={c.y + 0.1} width={c.w - 0.2} height={c.h - 0.2} rx={0.35} fill={fill(c.i)} stroke="var(--fg)" strokeOpacity={0.35} strokeWidth={0.08} />
      ))}
    </svg>
  );
}

const COS = Math.cos(Math.PI / 6);
/** Isometric projection: x to the right-down, z to the left-down, y up. */
const project = (x: number, y: number, z: number): [number, number] => [(x - z) * COS, -y + (x + z) * 0.5];

/** The U, F and R faces, isometric. */
function Iso({ fill, size, label }: { fill: (i: number) => string; size: number; label: string }) {
  const polys: { i: number; pts: string }[] = [];
  STICKER_POSITIONS.forEach((p, i) => {
    const n = STICKER_NORMALS[i];
    if (!(n[1] === 1 || n[2] === 1 || n[0] === 1)) return; // U, F, R only
    const c = [p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, p[2] + n[2] * 0.5];
    // two in-plane axes for this face
    const [u, v] = n[1] ? [[1, 0, 0], [0, 0, 1]] : n[2] ? [[1, 0, 0], [0, 1, 0]] : [[0, 0, 1], [0, 1, 0]];
    const h = 0.44;
    const corner = (a: number, b: number) => project(c[0] + (u[0] * a + v[0] * b) * h, c[1] + (u[1] * a + v[1] * b) * h, c[2] + (u[2] * a + v[2] * b) * h);
    polys.push({ i, pts: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(" ") });
  });
  return (
    <svg viewBox="-2.9 -2.75 5.8 5.6" width={size} height={size} role="img" aria-label={label}>
      {polys.map((p) => (
        <polygon key={p.i} points={p.pts} fill={fill(p.i)} stroke="var(--fg)" strokeOpacity={0.35} strokeWidth={0.05} strokeLinejoin="round" />
      ))}
    </svg>
  );
}
