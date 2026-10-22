import { describe, expect, it } from "vitest";
import { solvesCsv } from "@/lib/stats/csv";

describe("solvesCsv", () => {
  it("one row per solve; DNF has no time; header first", () => {
    const csv = solvesCsv([
      { id: "a", mode: "solo", dnf: false, time_ms: 12345, qtm: 60, tps: 4.861, scramble: "R U F'", created_at: "2026-10-22T10:00:00Z" },
      { id: "b", mode: "daily", dnf: true, time_ms: null, qtm: 0, tps: null, scramble: "L D", created_at: "2026-10-22T11:00:00Z" },
    ]);
    expect(csv.split("\n")).toEqual([
      "date,mode,time_seconds,dnf,moves_qtm,tps,scramble,solve_id",
      "2026-10-22T10:00:00Z,solo,12.345,0,60,4.86,R U F',a",
      "2026-10-22T11:00:00Z,daily,,1,0,,L D,b",
      "",
    ]);
  });
  it("quotes cells that need it", () => {
    const csv = solvesCsv([{ id: "c", mode: "solo", dnf: false, time_ms: 1000, qtm: 1, tps: 1, scramble: 'a,"b"', created_at: "x" }]);
    expect(csv).toContain('"a,""b"""');
  });
});
