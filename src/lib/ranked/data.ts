// Server-side reads for the ranked pages, as the signed-in user (RLS applies).
import "server-only";
import { isSupporter } from "@/components/SupporterBadge";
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
  opponent: { id: string; username: string | null; supporter: boolean } | null;
  /** Rating change for me, once resolved. */
  delta: { before: number; after: number } | null;
  /** My rated outcome (rating_history). A loss to a ghost has no winner, so use this, not winner. */
  outcome: "win" | "loss" | "draw" | null;
  ghost_solve_id: string | null;
  ghost_rating: number | null;
  resolved_vs_ghost: boolean;
  /** Whose ghost this match compares me against: readable once I've finished my solve (RLS). */
  ghost: { user_id: string; username: string; profile: string | null } | null;
}

type Base = Omit<MatchRow, "opponent" | "delta" | "outcome" | "ghost">;
const COLUMNS =
  "id, status, player_a, player_b, winner, created_at, resolved_at, my_participant_id, my_started_at, my_finished_at, " +
  "ghost_solve_id, ghost_rating, resolved_vs_ghost";

export async function loadMyMatches(supabase: Server, userId: string, limit = 30): Promise<MatchRow[]> {
  const { data: rows } = await supabase
    .from("my_matches")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!rows?.length) return [];
  return attach(supabase, userId, rows as unknown as Base[]);
}

export async function loadMatch(supabase: Server, userId: string, id: string): Promise<MatchRow | null> {
  const { data } = await supabase
    .from("my_matches")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return (await attach(supabase, userId, [data as unknown as Base]))[0];
}

async function attach(supabase: Server, userId: string, rows: Base[]): Promise<MatchRow[]> {
  const ghostIds = rows.map((r) => r.ghost_solve_id).filter(Boolean) as string[];
  const [{ data: ghosts }, { data: history }] = await Promise.all([
    // RLS returns a ghost solve only once I've finished my own solve in that match.
    ghostIds.length ? supabase.from("solves").select("id, user_id").in("id", ghostIds) : Promise.resolve({ data: [] }),
    supabase.from("rating_history").select("match_id, outcome, rating_before, rating_after").eq("user_id", userId).in("match_id", rows.map((r) => r.id)),
  ]);
  const oppIds = rows.map((r) => (r.player_a === userId ? r.player_b : r.player_a));
  const ids = [...new Set([...oppIds, ...(ghosts ?? []).map((g) => g.user_id)].filter(Boolean))] as string[];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, username, premium_until").in("id", ids) : { data: [] };
  const nameOf = (id: string) => (id === DELETED_PLAYER ? "deleted player" : (profiles?.find((p) => p.id === id)?.username ?? null));
  return rows.map((r) => {
    const oppId = r.player_a === userId ? r.player_b : r.player_a;
    const h = history?.find((x) => x.match_id === r.id);
    const g = r.player_a === userId ? ghosts?.find((x) => x.id === r.ghost_solve_id) : undefined;
    return {
      ...r,
      opponent: oppId ? { id: oppId, username: nameOf(oppId), supporter: isSupporter(profiles?.find((p) => p.id === oppId)?.premium_until) } : null,
      delta: h ? { before: h.rating_before, after: h.rating_after } : null,
      outcome: (h?.outcome as MatchRow["outcome"]) ?? null,
      ghost: g ? { user_id: g.user_id, username: nameOf(g.user_id) ?? "a player", profile: nameOf(g.user_id) } : null,
    };
  });
}
