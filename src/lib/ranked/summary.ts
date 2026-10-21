// What a player may learn about their own ranked match after submitting.
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** What the submitting player may now learn about their match. */
export async function matchSummary(admin: Admin, matchId: string, me: string) {
  const { data: m } = await admin
    .from("matches").select("status, player_a, player_b, winner").eq("id", matchId).single();
  if (!m) return undefined;
  const opponent = m.player_a === me ? m.player_b : m.player_a;
  if (m.status !== "resolved") {
    return { status: m.status, opponent_finished: false as const };
  }
  const [{ data: theirs }, { data: mine }] = await Promise.all([
    admin.from("solves").select("dnf, time_ms").eq("match_id", matchId).eq("user_id", opponent!).single(),
    admin.from("rating_history").select("rating_before, rating_after").eq("match_id", matchId).eq("user_id", me).single(),
  ]);
  return {
    status: m.status,
    opponent_finished: true as const,
    result: m.winner === null ? ("draw" as const) : m.winner === me ? ("win" as const) : ("loss" as const),
    opponent_time_ms: theirs?.dnf ? null : (theirs?.time_ms ?? null),
    rating_before: mine?.rating_before,
    rating_after: mine?.rating_after,
  };
}
