// Server-side reads for the ranked pages, as the signed-in user (RLS applies).
import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Server = Awaited<ReturnType<typeof createClient>>;

/** Placeholder profile that finished matches of deleted accounts are credited to (delete_account()). */
export const DELETED_PLAYER = "00000000-0000-0000-0000-000000000000";

export interface MatchRow {
  id: string;
  status: "open" | "both_claimed" | "resolved" | "bye" | "cancelled";
  player_a: string;
  player_b: string | null;
  winner: string | null;
  created_at: string;
  resolved_at: string | null;
  my_participant_id: string | null;
  my_started_at: string | null;
  my_finished_at: string | null;
  opponent: { id: string; username: string | null } | null;
  /** Rating change for me, once resolved. */
  delta: { before: number; after: number } | null;
}

export async function loadMyMatches(supabase: Server, userId: string, limit = 30): Promise<MatchRow[]> {
  const { data: rows } = await supabase
    .from("my_matches")
    .select("id, status, player_a, player_b, winner, created_at, resolved_at, my_participant_id, my_started_at, my_finished_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!rows?.length) return [];
  return attach(supabase, userId, rows as Omit<MatchRow, "opponent" | "delta">[]);
}

export async function loadMatch(supabase: Server, userId: string, id: string): Promise<MatchRow | null> {
  const { data } = await supabase
    .from("my_matches")
    .select("id, status, player_a, player_b, winner, created_at, resolved_at, my_participant_id, my_started_at, my_finished_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return (await attach(supabase, userId, [data as Omit<MatchRow, "opponent" | "delta">]))[0];
}

async function attach(supabase: Server, userId: string, rows: Omit<MatchRow, "opponent" | "delta">[]): Promise<MatchRow[]> {
  const oppIds = [...new Set(rows.map((r) => (r.player_a === userId ? r.player_b : r.player_a)).filter(Boolean))] as string[];
  const [{ data: profiles }, { data: history }] = await Promise.all([
    oppIds.length ? supabase.from("profiles").select("id, username").in("id", oppIds) : Promise.resolve({ data: [] }),
    supabase.from("rating_history").select("match_id, rating_before, rating_after").eq("user_id", userId).in("match_id", rows.map((r) => r.id)),
  ]);
  return rows.map((r) => {
    const oppId = r.player_a === userId ? r.player_b : r.player_a;
    const h = history?.find((x) => x.match_id === r.id);
    return {
      ...r,
      opponent: oppId
        ? { id: oppId, username: oppId === DELETED_PLAYER ? "deleted player" : (profiles?.find((p) => p.id === oppId)?.username ?? null) }
        : null,
      delta: h ? { before: h.rating_before, after: h.rating_after } : null,
    };
  });
}
