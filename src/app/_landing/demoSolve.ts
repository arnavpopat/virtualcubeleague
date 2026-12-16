// Landing-page demo: fixed showcase scrambles and a turn-by-turn "solve" for each
// (the scramble undone, with double turns as two quarter turns, like keyboard play).
// Fixed strings, not generated: real scrambles only ever come from the server.
import { invertMove, parseAlg } from "@/engine";

export const DEMO_SCRAMBLES: readonly string[] = [
  "R U2 F' L D2 B R' U F2 D' L2 B' U R2 F D L' U2 B2 R",
  "F2 D L' U B2 R D' F L2 U' R2 B D2 L F' U2 R' D B' L2",
  "U' L2 F R' D2 B U L' F2 R D' B2 L U2 F' D R2 B' U L'",
  "B D' R2 F U' L B2 D R' U2 F' L2 D' B R U F2 L' D2 R'",
  "L' F2 U R D' B2 L U2 R' F D2 B' U' L2 R F' D B2 U2 F",
];

export interface DemoStep {
  move: string;
  /** Wait before this turn, ms: a steady tempo with a short pause between "looks". */
  delay: number;
}

const TURN_MS = 140;
const LOOK_PAUSE_MS = 380;
const LOOKS = [4, 6, 3, 5, 7, 4, 5]; // moves per burst, cycled

/** The solve for a demo scramble: its inverse in quarter turns, paced like a person. */
export function demoSolve(scramble: string): DemoStep[] {
  const quarters = parseAlg(scramble).reverse().map(invertMove)
    .flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]));
  const steps: DemoStep[] = [];
  let look = 0;
  let left = LOOKS[0];
  for (const move of quarters) {
    const pause = left === 0 && steps.length > 0;
    if (left === 0) left = LOOKS[++look % LOOKS.length];
    steps.push({ move, delay: pause ? LOOK_PAUSE_MS : TURN_MS });
    left--;
  }
  return steps;
}
