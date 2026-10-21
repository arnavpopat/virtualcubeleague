// Live-room match scoring (docs/SPEC.md § 2.3). Shared by the server (match_result
// broadcast) and the client (scoreboard). Round winners come from the database
// (resolve_round_if_ready); this only aggregates them. Completion rules mirror
// resolve_round_if_ready: single = 1 round, bo3 = first to 2 (max 3), ao5 = 5 rounds.
import { averageOf } from "@/lib/solo/stats";

export type Format = "single" | "bo3" | "ao5";

export interface PlayerResult {
  user_id: string;
  time_ms: number | null;
  dnf: boolean;
}
export interface RoundResult {
  round_no: number;
  winner: string | null;
  results: PlayerResult[];
}
export interface MatchScore {
  complete: boolean;
  winner: string | null; // null while incomplete, or on a draw
  wins: Record<string, number>;
  /** ao5 only: each player's average once complete (ms), "DNF", or null before 5 rounds. */
  averages?: Record<string, number | "DNF" | null>;
}

export const ROUNDS_TO_PLAY: Record<Format, number> = { single: 1, bo3: 3, ao5: 5 };

export function scoreMatch(format: Format, players: string[], rounds: RoundResult[]): MatchScore {
  const wins: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]));
  for (const r of rounds) if (r.winner && r.winner in wins) wins[r.winner]++;

  if (format === "single") {
    const complete = rounds.length >= 1;
    return { complete, winner: complete ? rounds[0].winner : null, wins };
  }

  if (format === "bo3") {
    const complete = rounds.length >= 3 || players.some((p) => wins[p] >= 2);
    return { complete, winner: complete ? leader(players, (p) => wins[p], "high") : null, wins };
  }

  const averages: Record<string, number | "DNF" | null> = {};
  for (const p of players) {
    const times = rounds.map((r) => {
      const res = r.results.find((x) => x.user_id === p);
      return res && !res.dnf ? res.time_ms : null;
    });
    averages[p] = averageOf(times, 5);
  }
  const complete = rounds.length >= 5;
  const score = (p: string) => {
    const a = averages[p];
    return a === null || a === "DNF" ? Infinity : a;
  };
  return { complete, winner: complete ? leader(players, score, "low") : null, wins, averages };
}

/** The single best player by `value`, or null on a tie (or when nobody has a finite value). */
function leader(players: string[], value: (p: string) => number, better: "high" | "low"): string | null {
  const sorted = [...players].sort((a, b) => (better === "high" ? value(b) - value(a) : value(a) - value(b)));
  if (sorted.length === 0 || !Number.isFinite(value(sorted[0]))) return null;
  if (sorted.length > 1 && value(sorted[0]) === value(sorted[1])) return null;
  return sorted[0];
}
