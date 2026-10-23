// A solve_analysis row from the engine's CFOP analysis (src/engine/analysis.ts). Pure, so the
// submit routes, the backfill and the tests share it.
import type { MoveLog } from "@/engine";
import { analyze } from "@/engine/analysis";
import type { Json } from "@/lib/database.types";

export interface AnalysisRow {
  solve_id: string;
  user_id: string;
  method: "cfop" | "other";
  cross_face: number | null;
  stages: Json;
  cross_ms: number | null;
  f2l_ms: number | null;
  oll_ms: number | null;
  pll_ms: number | null;
  oll_case: string | null;
  pll_case: string | null;
}

export function analysisRow(solveId: string, userId: string, scramble: string, moves: MoveLog): AnalysisRow {
  const a = analyze(scramble, moves);
  const dur = (names: string[]) =>
    // Logs carry fractional ms (performance.now); the columns are whole ms.
    a.method === "cfop" ? Math.round(a.stages.filter((s) => names.includes(s.stage)).reduce((n, s) => n + s.duration_ms, 0)) : null;
  return {
    solve_id: solveId,
    user_id: userId,
    method: a.method,
    cross_face: a.cross_face,
    stages: a.stages as unknown as Json,
    cross_ms: dur(["cross"]),
    f2l_ms: dur(["f2l1", "f2l2", "f2l3", "f2l4"]),
    oll_ms: dur(["oll"]),
    pll_ms: dur(["pll"]),
    oll_case: a.oll_case,
    pll_case: a.pll_case,
  };
}
