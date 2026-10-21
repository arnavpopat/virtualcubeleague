// After a live-round solve is recorded (submit or forfeit): tell the room.
// player_finished carries no time (opponents only learn "Finished" mid-race);
// round_result and match_result follow once the database has resolved them.
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { broadcastRoom } from "./broadcast";
import { loadRoundResults } from "./rounds";
import { type Format, scoreMatch } from "./scoring";

type Admin = ReturnType<typeof createAdminClient>;

export async function announceRoundProgress(admin: Admin, roundId: string, userId: string) {
  const { data: rr } = await admin
    .from("room_rounds")
    .select("id, room_id, round_no, resolved_at, rooms(code, format, status)")
    .eq("id", roundId)
    .single();
  if (!rr?.rooms) return;
  const { code, format, status } = rr.rooms;

  await broadcastRoom(admin, code, "player_finished", { round_no: rr.round_no, user_id: userId });
  if (!rr.resolved_at) return;

  const rounds = await loadRoundResults(admin, rr.room_id);
  const round = rounds.find((r) => r.round_id === roundId);
  if (!round) return;
  await broadcastRoom(admin, code, "round_result", {
    round_no: round.round_no,
    winner: round.winner,
    scramble: round.scramble,
    results: round.results.map((r) => ({ ...r, qtm: round.qtm[r.user_id] ?? 0, moves: round.moves[r.user_id] ?? [] })),
  });

  if (status === "finished") {
    const { data: players } = await admin.from("room_players").select("user_id").eq("room_id", rr.room_id);
    const score = scoreMatch(format as Format, (players ?? []).map((p) => p.user_id), rounds);
    await broadcastRoom(admin, code, "match_result", {
      rounds: rounds.length, wins: score.wins, averages: score.averages ?? null, winner: score.winner,
    });
  }
}
