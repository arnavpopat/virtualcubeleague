// POST /api/admin/scrambles/refill  { count?, below? }
// Tops up the ranked scramble pool. Callers: an admin's session, or the service
// role key as a Bearer token (for a cron job). Idempotent: does nothing while
// at least `below` scrambles are unused.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_BATCH, POOL_TARGET, refillPool } from "@/lib/scramble/pool";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Generating a batch takes several seconds (more on a cold start).
export const maxDuration = 60;

const Body = z.object({
  count: z.number().int().min(1).max(MAX_BATCH).default(100),
  below: z.number().int().min(1).max(10_000).default(POOL_TARGET),
});

function isServiceBearer(request: Request): boolean {
  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
  return expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  const admin = createAdminClient();
  if (!isServiceBearer(request)) {
    const { data: { user } } = await (await createClient()).auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const { data: p } = await admin.from("profiles").select("is_admin").eq("id", user.id).single();
    if (!p?.is_admin) return NextResponse.json({ error: "admins only" }, { status: 403 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  return NextResponse.json(await refillPool(admin, parsed.data.count, parsed.data.below));
}
