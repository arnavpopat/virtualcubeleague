import type { Metadata } from "next";
import Link from "next/link";
import { historySummary, type HistoryRow } from "@/lib/ratingHistory";
import { type RankedGame, byBand, margins } from "@/lib/stats/ranked";
import { createClient } from "@/lib/supabase/server";
import { winStreaks } from "@/lib/tiers";
import { card } from "@/components/ui";
import { StatsNav } from "../StatsNav";

export const metadata: Metadata = { title: "Ranked stats · VirtualCubeLeague" };

const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

// Ranked stats: rating peak, streaks, win rate by how strong the opponent was, and how your
// times compared with theirs. Read as the player (RLS: own matches; opponents' solves once
// resolved; a ghost's solve once you finished).
export default async function RankedStatsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const head = (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold">Ranked stats</h1>
      <StatsNav active="/stats/ranked" />
    </header>
  );
  if (!user) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
        {head}
        <p className="text-muted"><Link className="link" href="/login?next=/stats/ranked">Sign in</Link> to see your ranked stats.</p>
      </div>
    );
  }
  const me = user.id;
  const [{ data: profile }, { data: ms }, { data: hist }] = await Promise.all([
    supabase.from("profiles").select("rating, wins, losses, draws").eq("id", me).single(),
    supabase.from("my_matches").select("id, player_a, player_b, rating_a, rating_b, ghost_solve_id, ghost_rating, resolved_vs_ghost")
      .eq("status", "resolved").order("resolved_at", { ascending: false }).limit(1000),
    supabase.from("rating_history").select("match_id, outcome, rating_before, rating_after, created_at")
      .eq("user_id", me).order("created_at", { ascending: false }).limit(1000),
  ]);
  const matches = ms ?? [];
  const rows = (hist ?? []).slice().reverse() as (HistoryRow & { match_id: string | null })[];

  // Times: my solve and the opponent's (or the ghost's) for each resolved match.
  const ids = matches.map((m) => m.id!);
  const solves: { id: string; match_id: string | null; user_id: string; dnf: boolean; time_ms: number | null }[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await supabase.from("solves").select("id, match_id, user_id, dnf, time_ms").in("match_id", ids.slice(i, i + 150));
    solves.push(...(data ?? []));
  }
  const ghostIds = matches.filter((m) => m.resolved_vs_ghost && m.ghost_solve_id).map((m) => m.ghost_solve_id!);
  if (ghostIds.length) {
    const { data } = await supabase.from("solves").select("id, match_id, user_id, dnf, time_ms").in("id", ghostIds);
    solves.push(...(data ?? []));
  }
  const timeOf = (s: (typeof solves)[number] | undefined) => (!s || s.dnf ? null : s.time_ms);

  const games: RankedGame[] = [];
  for (const m of matches) {
    const h = rows.find((r) => r.match_id === m.id);
    if (!h || !h.outcome) continue;
    const meA = m.player_a === me;
    const opp = m.resolved_vs_ghost ? m.ghost_rating : meA ? m.rating_b : m.rating_a;
    const mine = solves.find((s) => s.match_id === m.id && s.user_id === me);
    const theirs = m.resolved_vs_ghost
      ? solves.find((s) => s.id === m.ghost_solve_id)
      : solves.find((s) => s.match_id === m.id && s.user_id !== me);
    games.push({
      myRating: h.rating_before, oppRating: opp ?? h.rating_before,
      outcome: h.outcome as RankedGame["outcome"], myMs: timeOf(mine), theirMs: timeOf(theirs),
    });
  }
  const bands = byBand(games);
  const spread = margins(games);
  const summary = historySummary(rows, profile?.rating ?? 1500);
  const { current, best } = winStreaks(rows.map((r) => r.outcome));
  const total = (profile?.wins ?? 0) + (profile?.losses ?? 0) + (profile?.draws ?? 0);
  const maxBucket = Math.max(1, ...spread.buckets.map((b) => b.count));

  const tiles = [
    { label: "Rating", value: String(Math.round(profile?.rating ?? 1500)) },
    { label: "Peak", value: String(Math.round(summary.peak)) },
    { label: "Record", value: `${profile?.wins ?? 0}–${profile?.losses ?? 0}–${profile?.draws ?? 0}` },
    { label: "Win rate", value: total ? `${(((profile?.wins ?? 0) + (profile?.draws ?? 0) / 2) / total * 100).toFixed(1)}%` : "–" },
    { label: "Streak", value: String(current) },
    { label: "Best streak", value: String(best) },
  ];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10" data-testid="ranked-stats">
      {head}
      {!games.length ? (
        <p className="text-muted" data-testid="ranked-stats-empty">
          No ranked results yet. <Link className="link" href="/ranked">Find a match</Link> and they&apos;ll show up here.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {tiles.map((t) => (
              <div key={t.label} className={`${card} flex flex-col-reverse gap-1 p-4`}>
                <dt className="text-xs text-muted">{t.label}</dt>
                <dd className="font-mono text-xl font-semibold tabular-nums">{t.value}</dd>
              </div>
            ))}
          </dl>

          <section className={`${card} p-5`}>
            <h2 className="text-lg font-semibold">Win rate by opponent</h2>
            <p className="mb-3 text-xs text-muted">Opponent&apos;s rating compared with yours at the time. Draws count as half a win.</p>
            <table className="w-full text-sm tabular-nums" data-testid="win-by-band">
              <tbody>
                {bands.map((b) => (
                  <tr key={b.label} className="border-t border-line first:border-t-0">
                    <td className="w-1/3 py-2 pr-3">{b.label}</td>
                    <td className="w-1/2 pr-3">
                      <div className="h-2.5 rounded-full bg-surface-2" aria-hidden>
                        {b.winRate !== null && <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${Math.max(2, b.winRate * 100)}%` }} />}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-right font-mono">{pct(b.winRate)}</td>
                    <td className="whitespace-nowrap pl-3 text-right text-xs text-muted">{b.games} {b.games === 1 ? "game" : "games"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={`${card} p-5`}>
            <h2 className="text-lg font-semibold">Your time vs your opponent&apos;s</h2>
            <p className="mb-3 text-xs text-muted">
              Matches where you both finished. You DNF&apos;d {spread.myDnf}; your opponent DNF&apos;d {spread.theirDnf}.
            </p>
            <table className="w-full text-sm tabular-nums" data-testid="time-margins">
              <tbody>
                {spread.buckets.map((b) => (
                  <tr key={b.label}>
                    <td className="w-36 whitespace-nowrap py-1 pr-3 text-muted">{b.label}</td>
                    <td>
                      <div className="h-3 rounded bg-[var(--series-1)]" style={{ width: `${(b.count / maxBucket) * 100}%`, minWidth: b.count ? 4 : 0 }} aria-hidden />
                    </td>
                    <td className="w-10 text-right font-mono">{b.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
