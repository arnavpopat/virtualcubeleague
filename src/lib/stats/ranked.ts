// Ranked stats (new_docs/SPEC_2.md § 2.1): win rate by how strong the opponent was, and how
// your times compared with theirs. Pure.

export interface RankedGame {
  /** My rating going in, and the opponent's (a ghost's rating for ghost results). */
  myRating: number;
  oppRating: number;
  outcome: "win" | "loss" | "draw";
  /** Times in ms; null = DNF. */
  myMs: number | null;
  theirMs: number | null;
}

/** Opponent rating minus mine. */
export const BANDS = [
  { label: "Much lower (200+ below)", lo: -Infinity, hi: -200 },
  { label: "Lower (50–200 below)", lo: -200, hi: -50 },
  { label: "Even (within 50)", lo: -50, hi: 50 },
  { label: "Higher (50–200 above)", lo: 50, hi: 200 },
  { label: "Much higher (200+ above)", lo: 200, hi: Infinity },
] as const;

export interface BandRow {
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Wins (draws count half) over games, 0..1; null with no games. */
  winRate: number | null;
}

export function bandOf(diff: number): number {
  if (diff < -200) return 0;
  if (diff < -50) return 1;
  if (diff <= 50) return 2;
  if (diff <= 200) return 3;
  return 4;
}

export function byBand(games: readonly RankedGame[]): BandRow[] {
  const rows = BANDS.map((b) => ({ label: b.label, games: 0, wins: 0, draws: 0, losses: 0, winRate: null as number | null }));
  for (const g of games) {
    const r = rows[bandOf(g.oppRating - g.myRating)];
    r.games++;
    if (g.outcome === "win") r.wins++;
    else if (g.outcome === "draw") r.draws++;
    else r.losses++;
  }
  for (const r of rows) r.winRate = r.games ? (r.wins + r.draws / 2) / r.games : null;
  return rows;
}

export interface MarginBucket {
  label: string;
  count: number;
}

/**
 * How much faster or slower you were than your opponent (both finished), in 1-second buckets
 * from "5s+ faster" to "5s+ slower". DNFs are counted separately.
 */
export function margins(games: readonly RankedGame[]): { buckets: MarginBucket[]; myDnf: number; theirDnf: number } {
  const buckets: MarginBucket[] = [
    { label: "5s+ faster", count: 0 },
    ...[4, 3, 2, 1, 0].map((s) => ({ label: `${s}–${s + 1}s faster`, count: 0 })),
    ...[0, 1, 2, 3, 4].map((s) => ({ label: `${s}–${s + 1}s slower`, count: 0 })),
    { label: "5s+ slower", count: 0 },
  ];
  let myDnf = 0;
  let theirDnf = 0;
  for (const g of games) {
    if (g.myMs === null) { myDnf++; continue; }
    if (g.theirMs === null) { theirDnf++; continue; }
    const d = (g.myMs - g.theirMs) / 1000; // negative: I was faster
    const idx = d <= -5 ? 0 : d < 0 ? 1 + (4 - Math.floor(-d - 1e-9)) : d >= 5 ? 11 : 6 + Math.floor(d);
    buckets[Math.min(11, Math.max(0, idx))].count++;
  }
  return { buckets, myDnf, theirDnf };
}
