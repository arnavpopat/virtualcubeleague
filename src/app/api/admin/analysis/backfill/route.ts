// POST /api/admin/analysis/backfill { limit? }: analyze finished solves that have no
// solve_analysis yet (solves from before Phase 10, or a failed insert at submit). Admins or the
// service role key as a Bearer token. Call until `more` is false (scripts/backfill-analysis.mjs).
import { NextResponse } from "next/server";
import { z } from "zod";
import type { MoveLog } from "@/engine";
import { analysisRow } from "@/lib/analysis/row";
import { requireAdminRoute } from "@/lib/adminRoute";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const Body = z.object({ limit: z.number().int().min(1).max(2000).default(500) });

export async function POST(request: Request) {
  const denied = await requireAdminRoute(request);
  if (denied) return denied;
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const admin = createAdminClient();
  const { data: backlog, error } = await admin.rpc("analysis_backlog", { p_limit: parsed.data.limit });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (backlog ?? []).map((s) => analysisRow(s.id, s.user_id, s.scramble, s.moves as unknown as MoveLog));
  if (rows.length) {
    const { error: e } = await admin.from("solve_analysis").upsert(rows);
    if (e) return NextResponse.json({ error: e.message }, { status: 500 });
  }
  return NextResponse.json({ analyzed: rows.length, cfop: rows.filter((r) => r.method === "cfop").length, more: rows.length === parsed.data.limit });
}
