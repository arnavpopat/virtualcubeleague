// The slowest OLL or PLL cases on /stats (StageSplits), each with a link to drill it.
import Link from "next/link";
import type { CaseTime } from "@/lib/analysis/aggregate";
import { caseLabel, drillHref } from "@/lib/analysis/labels";

const secs = (ms: number) => (ms / 1000).toFixed(2);

export function SlowCases({ title, cases, testId }: { title: string; cases: CaseTime[]; testId: string }) {
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <h3 className="font-medium">{title}</h3>
      {cases.length ? (
        <ol className="flex flex-col text-sm">
          {cases.map((c) => (
            <li key={c.id} className="flex items-center gap-3 border-t border-line py-1.5 first:border-t-0">
              <span className="font-medium">{caseLabel(c.id)}</span>
              <span className="text-xs text-muted">×{c.count}</span>
              <span className="ml-auto font-mono tabular-nums">{secs(c.avg)}</span>
              {drillHref(c.id) && <Link className="link text-xs" href={drillHref(c.id)!}>Drill</Link>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">Cases show up after you&apos;ve seen one 3 times.</p>
      )}
    </div>
  );
}
