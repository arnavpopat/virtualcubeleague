// CSV export of the player's own solves (their data; new_docs/SPEC_2.md § 1 "exportable").
import type { MySolve } from "./useMySolves";

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function solvesCsv(solves: readonly MySolve[]): string {
  const rows = [["date", "mode", "time_seconds", "dnf", "moves_qtm", "tps", "scramble", "solve_id"]];
  for (const s of solves) {
    rows.push([
      s.created_at, s.mode, s.dnf || s.time_ms === null ? "" : (s.time_ms / 1000).toFixed(3), s.dnf ? "1" : "0",
      String(s.qtm), s.tps === null ? "" : s.tps.toFixed(2), s.scramble, s.id,
    ]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}
