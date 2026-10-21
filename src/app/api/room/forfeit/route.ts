// POST /api/room/forfeit { code, round_no, user_id }: the caller reports that the
// *other* player vanished mid-round. The server can't read Presence, so it checks
// heartbeats instead: DNF only if the target hasn't sent one for 30s, the round
// started over 30s ago, and the target hasn't finished.
import { NextResponse } from "next/server";
import { z } from "zod";
import { announceRoundProgress } from "@/lib/live/announce";
import { ROOM_CODE_RE, roomForMember } from "@/lib/live/membership";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const GRACE_MS = 30_000;
const Body = z.object({ code: z.string().regex(ROOM_CODE_RE), round_no: z.number().int().min(1), user_id: z.string().uuid() });

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const { code, round_no, user_id: target } = parsed.data;
  if (target === user.id) return NextResponse.json({ error: "can't forfeit yourself here" }, { status: 400 });

  const admin = createAdminClient();
  const member = await roomForMember(admin, code, user.id);
  const targetRow = member?.players.find((p) => p.user_id === target);
  if (!member || !targetRow) return NextResponse.json({ error: "not in this room" }, { status: 404 });

  const { data: round } = await admin
    .from("room_rounds").select("id, starts_at").eq("room_id", member.room.id).eq("round_no", round_no).maybeSingle();
  if (!round) return NextResponse.json({ error: "no such round" }, { status: 404 });
  const now = Date.now();
  if (now - new Date(round.starts_at).getTime() < GRACE_MS || now - new Date(targetRow.last_seen_at).getTime() < GRACE_MS) {
    return NextResponse.json({ error: "player is still connected" }, { status: 409 });
  }
  const { data: p } = await admin
    .from("participants").select("id, finished_at").eq("room_round_id", round.id).eq("user_id", target).maybeSingle();
  if (!p || p.finished_at) return NextResponse.json({ error: "already finished" }, { status: 409 });

  const { error } = await admin.rpc("solve_submit", {
    p_participant: p.id, p_dnf: true, p_time_ms: null as unknown as number, p_qtm: 0, p_htm: 0,
    p_inspection_ms: null as unknown as number, p_moves: [], p_flags: ["FORFEIT"],
  });
  if (error) {
    if (error.message.includes("already submitted")) return NextResponse.json({ error: "already finished" }, { status: 409 });
    return NextResponse.json({ error: "could not record" }, { status: 500 });
  }
  await announceRoundProgress(admin, round.id, target);
  return NextResponse.json({ ok: true });
}
