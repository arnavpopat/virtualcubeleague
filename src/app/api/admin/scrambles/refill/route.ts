// POST /api/admin/scrambles/refill  { count?, below? }
// Tops up the ranked scramble pool. Callers: an admin's session, or the service
// role key as a Bearer token (for a cron job). Idempotent: does nothing while
// at least `below` scrambles are unused.
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_BATCH, POOL_TARGET, refillPool } from "@/lib/scramble/pool";
import { requireAdminRoute } from "@/lib/adminRoute";
import { createAdminClient } from "@/lib/supabase/admin";

// Generating a batch takes several seconds (more on a cold start).
export const maxDuration = 60;

const Body = z.object({
  count: z.number().int().min(1).max(MAX_BATCH).default(100),
  below: z.number().int().min(1).max(10_000).default(POOL_TARGET),
});

export async function POST(request: Request) {
  const denied = await requireAdminRoute(request);
  if (denied) return denied;
  const admin = createAdminClient();
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  return NextResponse.json(await refillPool(admin, parsed.data.count, parsed.data.below));
}
