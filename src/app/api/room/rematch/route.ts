// POST /api/room/rematch { code }: same players, same format, new room (and new
// scrambles). Idempotent in SQL, so both players clicking lands them together.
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

  const { data: newCode, error } = await admin.rpc("room_rematch", { p_code: member.room.code, p_user: user.id });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: error.message.includes("not finished") ? 409 : 500 });
  }
  await broadcastRoom(admin, member.room.code, "rematch", { new_code: newCode });
  return NextResponse.json({ code: newCode });
}
