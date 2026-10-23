// POST /api/trainer/alg  { set, case_id, alg }   (alg "" clears it)
// Saves a player's own algorithm for a trainer case, only if it actually solves the case
// (engine check, the same one the case tests use). Clients can't write the alg column themselves.
import { NextResponse } from "next/server";
import { z } from "zod";
import { algSolvesCase } from "@/engine/cases/verify";
import { SETS, isCaseSet } from "@/lib/trainer/sets";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ set: z.string(), case_id: z.string().max(40), alg: z.string().max(200) });

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isCaseSet(parsed.data.set)) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const { set, case_id, alg } = parsed.data as { set: "f2l" | "oll" | "pll"; case_id: string; alg: string };
  const c = SETS[set].cases.find((x) => x.id === case_id);
  if (!c) return NextResponse.json({ error: "unknown case" }, { status: 404 });
  const clean = alg.trim().replace(/\s+/g, " ");
  if (clean && !algSolvesCase(set, c, clean)) {
    return NextResponse.json({ error: "That algorithm doesn't solve this case." }, { status: 422 });
  }
  const { error } = await createAdminClient().from("trainer_case_prefs").upsert(
    { user_id: user.id, case_set: set, case_id, alg: clean || null, updated_at: new Date().toISOString() },
    { onConflict: "user_id,case_set,case_id" },
  );
  if (error) return NextResponse.json({ error: "could not save" }, { status: 500 });
  return NextResponse.json({ alg: clean || null });
}
