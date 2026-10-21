// Resolved live-round results, readable by room members (RLS: solves of resolved
// rounds) or the service role. Shared by the room page and the server announcer.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { LogEntry } from "@/engine";
import type { Database } from "@/lib/database.types";
import type { RoundResult } from "./scoring";

export interface RoundDetail extends RoundResult {
  round_id: string;
  scramble: string | null;
  moves: Record<string, LogEntry[]>;
  qtm: Record<string, number>;
}

export async function loadRoundResults(supabase: SupabaseClient<Database>, roomId: string): Promise<RoundDetail[]> {
  const { data: rounds } = await supabase
    .from("room_rounds")
    .select("id, round_no, winner, resolved_at")
    .eq("room_id", roomId)
    .not("resolved_at", "is", null)
    .order("round_no");
  if (!rounds?.length) return [];
  const { data: solves } = await supabase
    .from("solves")
    .select("room_round_id, user_id, time_ms, dnf, qtm, moves, scramble")
    .in("room_round_id", rounds.map((r) => r.id));
  return rounds.map((r) => {
    const mine = (solves ?? []).filter((s) => s.room_round_id === r.id);
    return {
      round_id: r.id,
      round_no: r.round_no,
      winner: r.winner,
      scramble: mine[0]?.scramble ?? null,
      results: mine.map((s) => ({ user_id: s.user_id, time_ms: s.dnf ? null : s.time_ms, dnf: s.dnf })),
      moves: Object.fromEntries(mine.map((s) => [s.user_id, (s.moves ?? []) as unknown as LogEntry[]])),
      qtm: Object.fromEntries(mine.map((s) => [s.user_id, s.qtm])),
    };
  });
}
