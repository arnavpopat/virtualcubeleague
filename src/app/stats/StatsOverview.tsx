"use client";

// /stats: summary, personal bests (current and best of each average), the trend of ao5 / ao12 /
// ao100, and PB history. Computed in a Web Worker from the player's own solves.
import Link from "next/link";
import { useMemo, useState } from "react";
import { TrendChart } from "@/components/TrendChart";
import { type Avg, type PbKey } from "@/lib/stats/averages";
import { useMySolves } from "@/lib/stats/useMySolves";
import { useStats } from "@/lib/stats/useStats";
import { formatTime } from "@/lib/format";
import { card } from "@/components/ui";
import { type ModeChoice, ModeFilter } from "./ModeFilter";

const ROWS: { key: PbKey; label: string }[] = [
  { key: "single", label: "Single" },
  { key: "mo3", label: "Mo3" },
  { key: "ao5", label: "Ao5" },
  { key: "ao12", label: "Ao12" },
  { key: "ao50", label: "Ao50" },
  { key: "ao100", label: "Ao100" },
  { key: "ao1000", label: "Ao1000" },
];
const LABEL = Object.fromEntries(ROWS.map((r) => [r.key, r.label])) as Record<PbKey, string>;
const show = (v: Avg) => (v === null ? "–" : v === "DNF" ? "DNF" : formatTime(Math.round(v)));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function hours(ms: number) {
  const m = Math.round(ms / 60_000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export function StatsOverview({ userId }: { userId: string }) {
  const { solves, error } = useMySolves(userId);
  const [mode, setMode] = useState<ModeChoice>("all");
  const shown = useMemo(() => solves && (mode === "all" ? solves : solves.filter((s) => s.mode === mode)), [solves, mode]);
  const times = useMemo(() => shown && shown.map((s) => (s.dnf ? null : s.time_ms)), [shown]);
  const stats = useStats(times);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: solves?.length ?? 0 };
    for (const s of solves ?? []) c[s.mode] = (c[s.mode] ?? 0) + 1;
    return c;
  }, [solves]);

  if (error) return <p className="text-danger">{error}</p>;
  if (!solves || !stats || !shown) return <p className="text-muted" data-testid="stats-loading">Loading your solves…</p>;
  if (!solves.length) {
    return (
      <p className="text-muted" data-testid="stats-empty">
        No solves yet. Play some <Link className="link" href="/solo">Solo</Link>, <Link className="link" href="/ranked">Ranked</Link> or the <Link className="link" href="/daily">Daily</Link>, and your stats show up here.
      </p>
    );
  }

  const summary = [
    { label: "Solves", value: String(stats.count), note: stats.dnfs ? `${stats.dnfs} DNF` : undefined },
    { label: "Mean", value: stats.mean === null ? "–" : formatTime(Math.round(stats.mean)) },
    { label: "Std dev", value: stats.sd === null ? "–" : formatTime(Math.round(stats.sd)) },
    { label: "Time solving", value: hours(stats.totalMs) },
  ];
  const at = (i: number | null) => (i === null ? null : shown[i]?.created_at ?? null);

  return (
    <div className="flex flex-col gap-6" data-testid="stats-overview">
      <ModeFilter value={mode} onChange={setMode} counts={counts} />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summary.map((s) => (
          <div key={s.label} className={`${card} flex flex-col-reverse gap-1 p-4`}>
            <dt className="text-xs text-muted">{s.label}{s.note && ` · ${s.note}`}</dt>
            <dd className="font-mono text-2xl font-semibold tabular-nums" data-testid={`stat-${s.label.toLowerCase().replace(/ /g, "-")}`}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <section className={`${card} p-5`}>
        <h2 className="mb-3 text-lg font-semibold">Personal bests</h2>
        <table className="w-full text-sm tabular-nums" data-testid="pb-table">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-normal" />
              <th className="text-right font-normal">Current</th>
              <th className="text-right font-normal">Best</th>
              <th className="hidden pl-4 text-left font-normal sm:table-cell">Set</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const pb = stats.pbs[r.key];
              const when = at(pb.at);
              return (
                <tr key={r.key} className="border-t border-line" data-testid={`pb-${r.key}`}>
                  <td className="py-2 font-medium">{r.label}</td>
                  <td className="text-right font-mono">{show(pb.current)}</td>
                  <td className="text-right font-mono font-semibold">{show(pb.best)}</td>
                  <td className="hidden pl-4 text-muted sm:table-cell">
                    {when && pb.at !== null && (r.key === "single"
                      ? <Link className="hover:underline" href={`/stats/solve/${shown[pb.at].id}`}>{day(when)}</Link>
                      : day(when))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className={`${card} p-5`}>
        <h2 className="mb-3 text-lg font-semibold">Trend</h2>
        <TrendChart
          title="Rolling averages over your solves"
          series={[
            { label: "ao5", values: stats.series.ao5 },
            { label: "ao12", values: stats.series.ao12 },
            { label: "ao100", values: stats.series.ao100 },
          ]}
        />
      </section>

      {stats.history.length > 0 && (
        <section className={`${card} p-5`}>
          <h2 className="mb-3 text-lg font-semibold">PB history</h2>
          <ol className="flex flex-col text-sm tabular-nums" data-testid="pb-history">
            {[...stats.history].reverse().slice(0, 40).map((h) => (
              <li key={`${h.kind}-${h.at}`} className="flex justify-between gap-3 border-t border-line py-1.5 first:border-t-0">
                <span><span className="font-medium">{LABEL[h.kind]}</span> <span className="font-mono">{formatTime(Math.round(h.value))}</span></span>
                <span className="text-muted">{day(shown[h.at].created_at)} · solve {h.at + 1}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
