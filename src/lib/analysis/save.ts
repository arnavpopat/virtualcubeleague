// Store the analysis of a just-submitted solve (service role). Never fails the submit: the
// solve is already saved, and the backfill (POST /api/admin/analysis/backfill) catches gaps.
import type { MoveLog } from "@/engine";
import type { createAdminClient } from "@/lib/supabase/admin";
import { analysisRow } from "./row";

export async function saveAnalysis(
  admin: ReturnType<typeof createAdminClient>, solveId: string, userId: string, scramble: string, moves: MoveLog,
): Promise<void> {
  try {
    const { error } = await admin.from("solve_analysis").upsert(analysisRow(solveId, userId, scramble, moves));
    if (error) console.error("solve_analysis insert failed", { solve: solveId, error: error.message });
  } catch (e) {
    console.error("analysis failed", { solve: solveId, error: String(e) });
  }
}
