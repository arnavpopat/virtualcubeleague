// Server-side room lookups for the room route handlers (service role).
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export { ROOM_CODE_RE } from "./code";

/** The room and its players if `userId` is a member, else null. */
export async function roomForMember(admin: Admin, code: string, userId: string) {
  const { data: room } = await admin.from("rooms").select("id, code, status, format").eq("code", code.toUpperCase()).maybeSingle();
  if (!room) return null;
  const { data: players } = await admin.from("room_players").select("user_id, last_seen_at").eq("room_id", room.id);
  if (!players?.some((p) => p.user_id === userId)) return null;
  return { room, players };
}
