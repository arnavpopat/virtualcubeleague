// Per-solve CFOP breakdown (new_docs/SPEC_2.md § 2.3, premium): the stage bar, then each stage's
// time, moves, TPS and recognition pause, the cross color and the OLL / PLL cases with a link
// to drill them. Pages render it only with a solve_analysis row, which RLS returns only to
// premium players. No hooks, so server pages can use it.
import Link from "next/link";
import type { AnalysisLite } from "@/lib/analysis/aggregate";
import { COLOR_NAMES, STAGE_LABEL, caseLabel, drillHref } from "@/lib/analysis/labels";
import { formatTime } from "@/lib/format";
import { card } from "./ui";
import { StageBar } from "./StageBar";
import { StageLegend } from "./StageLegend";

export interface BreakdownAnalysis extends AnalysisLite {
  method: string;
  cross_face: number | null;
}

const secs = (ms: number) => (ms / 1000).toFixed(2);

function caseName(id: string | null) {
  const href = drillHref(id);
  return (
    <>
      <span className="font-medium">{caseLabel(id)}</span>
      {href && <> <Link className="link text-xs" href={href}>Drill</Link></>}
    </>
  );
}

export function CfopBreakdown({ analysis: a, inspectionMs }: { analysis: BreakdownAnalysis; inspectionMs: number | null }) {
  const color = a.cross_face !== null ? COLOR_NAMES[a.cross_face] : null;
  if (a.method !== "cfop") {
    return (
      <section className={`${card} w-full p-5`} data-testid="cfop-breakdown" data-method="other">
        <h2 className="mb-1 text-lg font-semibold">CFOP breakdown</h2>
        <p className="text-sm text-muted">
          This solve doesn&apos;t follow CFOP{color ? ` (the ${color} cross came too late)` : ""}, so there are no stage splits. Totals are above.
        </p>
      </section>
    );
  }
  const ms = { cross: a.cross_ms ?? 0, f2l: a.f2l_ms ?? 0, oll: a.oll_ms ?? 0, pll: a.pll_ms ?? 0 };
  return (
    <section className={`${card} flex w-full flex-col gap-4 p-5`} data-testid="cfop-breakdown" data-method="cfop">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">CFOP breakdown</h2>
        <p className="text-sm text-muted">
          <span className="capitalize">{color}</span> cross · OLL: {caseName(a.oll_case)} · PLL: {caseName(a.pll_case)}
        </p>
      </header>
      <div className="flex flex-col gap-2">
        <StageBar ms={ms} label="Time per stage" />
        <StageLegend ms={ms} />
      </div>
      <table className="w-full text-sm tabular-nums [&_td+td]:pl-3 [&_th+th]:pl-3" data-testid="stage-table">
        <thead>
          <tr className="text-left text-muted">
            <th className="py-1 font-normal">Stage</th>
            <th className="text-right font-normal">Time</th>
            <th className="text-right font-normal">Moves</th>
            <th className="text-right font-normal">TPS</th>
            <th className="text-right font-normal" title="Recognition: from the previous stage finishing to this stage's first move">
              <span className="sm:hidden">Pause</span><span className="hidden sm:inline">Recognition</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {inspectionMs !== null && (
            <tr className="border-t border-line text-muted">
              <td className="py-1.5">Inspection</td>
              <td className="text-right font-mono">{secs(inspectionMs)}</td>
              <td colSpan={3} />
            </tr>
          )}
          {a.stages.map((s) => (
            <tr key={s.stage} className="border-t border-line" data-testid={`stage-${s.stage}`}>
              <td className="py-1.5 font-medium">{STAGE_LABEL[s.stage]}</td>
              {s.moves === 0 ? (
                <td colSpan={4} className="text-right text-muted">skip</td>
              ) : (
                <>
                  <td className="text-right font-mono">{secs(s.duration_ms)}</td>
                  <td className="text-right font-mono">{s.moves}</td>
                  <td className="text-right font-mono">{s.tps.toFixed(2)}</td>
                  <td className="text-right font-mono">{s.stage === "cross" ? "–" : secs(s.pause_ms)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted">Stage times include the recognition pause. F2L total {formatTime(ms.f2l)}.</p>
    </section>
  );
}
