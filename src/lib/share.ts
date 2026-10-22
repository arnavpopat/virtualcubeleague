// Public "share my result" data for a finished ranked match. Privacy: only the sharing
// player's username, time, result and rating change; the opponent appears only as a
// rating (privacy policy § Sharing results). Reads with the service role.
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { USERNAME_RE } from "@/lib/username";

export interface SharedResult {
  username: string;
  outcome: "win" | "loss" | "draw";
  timeMs: number | null; // null = DNF
  ratingBefore: number;
  ratingAfter: number;
  opponentRating: number;
  /** Rated one-sided against a ghost (nobody claimed the match in 24h). */
  vsGhost: boolean;
}

export async function loadSharedResult(matchId: string, username: string): Promise<SharedResult | null> {
  if (!/^[0-9a-f-]{36}$/.test(matchId) || !USERNAME_RE.test(username)) return null;
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("id, username").ilike("username", username.replace(/_/g, "\\_")).maybeSingle();
  if (!p?.username) return null;
  const { data: m } = await admin
    .from("matches").select("status, player_a, player_b, winner, ghost_rating, resolved_vs_ghost").eq("id", matchId).maybeSingle();
  if (!m || m.status !== "resolved" || (m.player_a !== p.id && m.player_b !== p.id)) return null;
  const opponent = m.player_a === p.id ? m.player_b : m.player_a;
  const [{ data: solve }, { data: mine }, { data: theirs }] = await Promise.all([
    admin.from("solves").select("dnf, time_ms").eq("match_id", matchId).eq("user_id", p.id).maybeSingle(),
    admin.from("rating_history").select("outcome, rating_before, rating_after").eq("match_id", matchId).eq("user_id", p.id).maybeSingle(),
    opponent
      ? admin.from("rating_history").select("rating_before").eq("match_id", matchId).eq("user_id", opponent).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!mine) return null;
  return {
    username: p.username,
    // From rating history: a loss to a ghost has no winner either, so winner alone can't tell it from a draw.
    outcome: (mine.outcome as SharedResult["outcome"] | null) ?? (m.winner === null ? "draw" : m.winner === p.id ? "win" : "loss"),
    timeMs: solve && !solve.dnf ? solve.time_ms : null,
    ratingBefore: mine.rating_before,
    ratingAfter: mine.rating_after,
    opponentRating: m.resolved_vs_ghost ? (m.ghost_rating ?? 1500) : (theirs?.rating_before ?? 1500),
    vsGhost: m.resolved_vs_ghost,
  };
}

export function headline(r: SharedResult): string {
  return r.outcome === "win" ? `${r.username} won a ranked match` : r.outcome === "draw" ? `${r.username} drew a ranked match` : `${r.username} played a ranked match`;
}
