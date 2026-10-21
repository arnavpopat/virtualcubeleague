// POST /api/room/start { code } (docs/API.md): once everyone is ready, create the
// next round and broadcast round_start. The scramble is never in the broadcast;
// clients fetch it with room_round_scramble once starts_at passes.
import { NextResponse } from "next/server";
import { z } from "zod";
import { broadcastRoom } from "@/lib/live/broadcast";
import { ROOM_CODE_RE, roomForMember } from "@/lib/live/membership";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ code: z.string().regex(ROOM_CODE_RE) });

export async function POST(request: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const admin = createAdminClient();
  const member = await roomForMember(admin, parsed.data.code, user.id);
  if (!member) return NextResponse.json({ error: "not a member" }, { status: 404 });

  // Both players may call this at once; the room row lock lets exactly one through.
  const { data: round, error } = await admin.rpc("room_start_round", { p_code: member.room.code });
  if (error) {
    const conflict = /not all ready|not in lobby|pool empty/.test(error.message);
    return NextResponse.json({ error: error.message }, { status: conflict ? 409 : 500 });
  }
  const payload = { round_id: round.id, round_no: round.round_no, starts_at: round.starts_at };
  await broadcastRoom(admin, member.room.code, "round_start", payload);
  return NextResponse.json(payload);
}
