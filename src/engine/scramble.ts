// Applies a scramble string. Scrambles are generated server-side only (docs/CUBE_ENGINE.md § 6).
import { type CubeState, applyAll, solved } from "./cube";
import { parseAlg } from "./moves";

/** The state after applying `scramble` to a solved cube. Throws on invalid notation. */
export function applyScramble(scramble: string): CubeState {
  return applyAll(solved(), parseAlg(scramble));
}
