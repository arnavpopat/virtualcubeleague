// POST /api/admin/solves/review  { solve_id, verdict: "approved" | "removed" | null }
// Admins approve a flagged solve (it counts as clean), remove it (off the leaderboards and the
// player's best single, never a ghost), or clear the verdict. Match results and ratings stay.
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({
  solve_id: z.string().uuid(),
  verdict: z.enum(["approved", "removed"]).nullable(),
});

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!p?.is_admin) return NextResponse.json({ error: "admins only" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const { solve_id, verdict } = parsed.data;
  const { error } = await admin.rpc("admin_review_solve", { p_solve: solve_id, p_verdict: verdict, p_admin: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  console.info("solve review", { by: user.id, solve_id, verdict });
  return NextResponse.json({ ok: true });
}
