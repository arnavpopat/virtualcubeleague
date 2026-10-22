// The instant, unrated comparison against a ghost (new_docs/SPEC_2.md § 12). Same rule as
// resolve_vs_ghost() in SQL: a DNF loses, within 10 ms is a draw.

export type GhostResult = "win" | "loss" | "draw";

export interface VersusGhost {
  result: GhostResult;
  /** How far ahead or behind, in ms; null when you DNF'd. */
  marginMs: number | null;
}

export function versusGhost(mine: { dnf: boolean; time_ms: number | null }, ghostMs: number): VersusGhost {
  if (mine.dnf || mine.time_ms === null) return { result: "loss", marginMs: null };
  const diff = mine.time_ms - ghostMs;
  if (Math.abs(diff) <= 10) return { result: "draw", marginMs: Math.abs(diff) };
  return { result: diff < 0 ? "win" : "loss", marginMs: Math.abs(diff) };
}
