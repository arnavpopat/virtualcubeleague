// POST /api/admin/daily/removal  { event_id, user_id, remove, reason? }
// Admins take a result off a daily leaderboard (suspected leak or cheating), or put it back.
// The solves themselves stay; daily_leaderboard() and daily_streak() skip removed results.
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({
  event_id: z.string().uuid(),
  user_id: z.string().uuid(),
  remove: z.boolean(),
  reason: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("is_admin").eq("id", user.id).single();
  if (!p?.is_admin) return NextResponse.json({ error: "admins only" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const b = parsed.data;
  const { error } = b.remove
    ? await admin.from("daily_removals").upsert({ event_id: b.event_id, user_id: b.user_id, removed_by: user.id, reason: b.reason ?? null })
    : await admin.from("daily_removals").delete().eq("event_id", b.event_id).eq("user_id", b.user_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  console.info("daily removal", { by: user.id, ...b });
  return NextResponse.json({ ok: true });
}
