// What a player may learn about their own ranked match after submitting.
import "server-only";
import { DELETED_PLAYER } from "@/lib/ranked/data";
import { type GhostResult, versusGhost } from "@/lib/ranked/ghost";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export interface GhostSummary {
  username: string;
  rating: number;
  time_ms: number;
  result: GhostResult;
}

/** What the submitting player may now learn about their match. */
export async function matchSummary(admin: Admin, matchId: string, me: string) {
  const { data: m } = await admin
    .from("matches").select("status, player_a, player_b, winner, ghost_solve_id, ghost_rating").eq("id", matchId).single();
  if (!m) return undefined;
  const opponent = m.player_a === me ? m.player_b : m.player_a;
  const ghost = m.player_a === me && m.ghost_solve_id ? await ghostSummary(admin, matchId, me, m.ghost_solve_id, m.ghost_rating) : undefined;
  if (m.status !== "resolved" || !opponent) {
    return { status: m.status, opponent_finished: false as const, ...(ghost && { ghost }) };
  }
  const [{ data: theirs }, { data: mine }] = await Promise.all([
    admin.from("solves").select("dnf, time_ms").eq("match_id", matchId).eq("user_id", opponent).single(),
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

/** The instant, unrated comparison against the match's ghost, once I've submitted. */
async function ghostSummary(admin: Admin, matchId: string, me: string, ghostSolve: string, rating: number | null): Promise<GhostSummary | undefined> {
  const [{ data: g }, { data: mine }] = await Promise.all([
    admin.from("solves").select("user_id, time_ms").eq("id", ghostSolve).maybeSingle(),
    admin.from("solves").select("dnf, time_ms").eq("match_id", matchId).eq("user_id", me).maybeSingle(),
  ]);
  if (!g || g.time_ms === null || !mine) return undefined;
  const { data: p } = await admin.from("profiles").select("username").eq("id", g.user_id).maybeSingle();
  return {
    username: g.user_id === DELETED_PLAYER ? "deleted player" : (p?.username ?? "a player"),
    rating: Math.round(rating ?? 1500),
    time_ms: g.time_ms,
    result: versusGhost(mine, g.time_ms).result,
  };
}
