// Random-MOVE scramble for anonymous solo practice only (docs/BUILD_ORDER.md
// Phase 2). Ranked and signed-in solves use server-side random-state scrambles.

const FACES = ["U", "D", "R", "L", "F", "B"] as const;
const AXIS: Record<string, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
const SUFFIXES = ["", "'", "2"] as const;

export function randomMoveScramble(length = 25, random: () => number = Math.random): string {
  const out: string[] = [];
  let prev = "";
  let prevPrev = "";
  while (out.length < length) {
    const face = FACES[Math.floor(random() * FACES.length)];
    if (face === prev) continue; // R R
    if (AXIS[face] === AXIS[prev] && AXIS[face] === AXIS[prevPrev]) continue; // R L R
    out.push(face + SUFFIXES[Math.floor(random() * SUFFIXES.length)]);
    prevPrev = prev;
    prev = face;
  }
  return out.join(" ");
}
