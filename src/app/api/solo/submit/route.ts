// POST /api/solo/submit (docs/API.md): verify a signed-in solo solve with the
// engine and store it. Solo never touches rating.
import { NextResponse } from "next/server";
import { z } from "zod";
import { verify } from "@/engine";
import { saveAnalysis } from "@/lib/analysis/save";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { verifyScrambleToken } from "@/lib/solo/token";

const Body = z.object({
  scramble: z.string().min(1).max(200),
  token: z.string().min(1).max(200),
  moves: z.array(z.object({ m: z.string().max(4), t: z.number().finite() })).min(1).max(1000),
  inspection_ms: z.number().int().min(0).max(60_000),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const { scramble, token, moves, inspection_ms } = parsed.data;

  const issuedAt = verifyScrambleToken(process.env.SUPABASE_SERVICE_ROLE_KEY!, user.id, scramble, token);
  if (issuedAt === null) return NextResponse.json({ error: "scramble not issued by this server" }, { status: 400 });

  const result = verify(scramble, moves);
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 422 });
  // The solve can't have taken longer than the time since the scramble was issued.
  if (result.time_ms > Date.now() - issuedAt) return NextResponse.json({ error: "clock mismatch" }, { status: 422 });

  const admin = createAdminClient();
  const { count } = await admin
    .from("solves").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("scramble", scramble);
  if (count) return NextResponse.json({ error: "already submitted" }, { status: 409 });

  const { data: id, error } = await admin.rpc("solo_submit", {
    p_user: user.id,
    p_scramble: scramble,
    p_time_ms: result.time_ms,
    p_qtm: result.qtm,
    p_htm: result.htm,
    p_inspection_ms: inspection_ms,
    p_moves: moves,
    p_flags: result.flags,
  });
  if (error) {
    console.error("solo_submit failed", { user: user.id, error: error.message });
    return NextResponse.json({ error: "could not save" }, { status: 500 });
  }
  await saveAnalysis(admin, id, user.id, scramble, moves);
  return NextResponse.json({ solve: { id, time_ms: result.time_ms, qtm: result.qtm, tps: result.tps } });
}
