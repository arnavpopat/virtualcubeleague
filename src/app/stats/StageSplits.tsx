"use client";

// /stats premium panel (new_docs/SPEC_2.md § 2.3): the average split per stage over the last 12 /
// 100 / all CFOP solves as stacked bars, the slowest OLL and PLL cases (seen 3+ times) with a
// Drill link, and the average recognition pause before each stage. Follows the page's mode filter.
import { useMemo } from "react";
import { StageBar } from "@/components/StageBar";
import { StageLegend } from "@/components/StageLegend";
import { card } from "@/components/ui";
import { type Splits, averagePauses, averageSplits, slowestCases } from "@/lib/analysis/aggregate";
import { STAGE_LABEL } from "@/lib/analysis/labels";
import { useMyAnalysis } from "@/lib/analysis/useMyAnalysis";
import { formatTime } from "@/lib/format";
import type { MySolve } from "@/lib/stats/useMySolves";
import { SlowCases } from "./SlowCases";

const total = (s: Splits) => s.cross + s.f2l + s.oll + s.pll;
const secs = (ms: number) => (ms / 1000).toFixed(2);

export function StageSplits({ userId, solves }: { userId: string; solves: MySolve[] }) {
  const { analysis, error } = useMyAnalysis(userId);
  const view = useMemo(() => {
    if (!analysis) return null;
    const rows = solves.flatMap((s) => {
      const a = !s.dnf && analysis.get(s.id);
      return a && a.method === "cfop" ? [a] : [];
    });
    const windows = [
      { label: "Last 12", splits: rows.length >= 12 ? averageSplits(rows.slice(-12)) : null },
      { label: "Last 100", splits: rows.length >= 100 ? averageSplits(rows.slice(-100)) : null },
      { label: "All", splits: averageSplits(rows) },
    ].filter((w): w is { label: string; splits: Splits } => w.splits !== null);
    return {
      count: rows.length,
      windows,
      scale: Math.max(1, ...windows.map((w) => total(w.splits))),
      oll: slowestCases(rows, "oll"),
      pll: slowestCases(rows, "pll"),
      pauses: averagePauses(rows),
    };
  }, [analysis, solves]);

  if (error) return <p className="text-danger">{error}</p>;
  if (!view) return <p className="text-sm text-muted">Loading your stage splits…</p>;
  if (!view.count) {
    return (
      <section className={`${card} p-5`} data-testid="stage-splits" data-count={0}>
        <h2 className="mb-1 text-lg font-semibold">Stage splits</h2>
        <p className="text-sm text-muted">No CFOP solves here yet. Splits show up once a solve is recognized as cross, F2L, OLL, PLL.</p>
      </section>
    );
  }
  const maxPause = Math.max(1, ...view.pauses.map((p) => p.avg ?? 0));

  return (
    <section className={`${card} flex flex-col gap-5 p-5`} data-testid="stage-splits" data-count={view.count}>
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Stage splits</h2>
        <span className="text-xs text-muted">{view.count} CFOP {view.count === 1 ? "solve" : "solves"}</span>
      </header>

      <div className="flex flex-col gap-3">
        <StageLegend />
        <div className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-x-3 gap-y-2 text-sm">
          {view.windows.map((w) => (
            <div key={w.label} className="contents" data-testid="split-row">
              <span className="text-muted">{w.label}</span>
              <StageBar ms={w.splits} scale={view.scale} label={`${w.label}: average time per stage`} />
              <span className="text-right font-mono tabular-nums">{formatTime(total(w.splits))}</span>
            </div>
          ))}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Show as table</summary>
          <table className="mt-2 w-full tabular-nums">
            <thead>
              <tr className="text-left text-muted">
                <th className="font-normal" />
                {["Cross", "F2L", "OLL", "PLL"].map((h) => <th key={h} className="text-right font-normal">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {view.windows.map((w) => (
                <tr key={w.label} className="border-t border-line">
                  <td className="py-1">{w.label}</td>
                  {[w.splits.cross, w.splits.f2l, w.splits.oll, w.splits.pll].map((ms, k) => (
                    <td key={k} className="text-right font-mono">{secs(ms)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <SlowCases title="Slowest OLLs" cases={view.oll} testId="slowest-oll" />
        <SlowCases title="Slowest PLLs" cases={view.pll} testId="slowest-pll" />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-medium">Recognition pauses</h3>
        <p className="text-xs text-muted">Average time from finishing one stage to the first move of the next.</p>
        <ul className="flex flex-col gap-1.5 text-sm" data-testid="pauses">
          {view.pauses.map((p) => (
            <li key={p.stage} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-3">
              <span className="text-muted">{STAGE_LABEL[p.stage]}</span>
              <span className="h-2 rounded bg-[var(--series-1)]" style={{ width: `${((p.avg ?? 0) / maxPause) * 100}%` }} />
              <span className="text-right font-mono tabular-nums">{p.avg === null ? "–" : secs(p.avg)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
