// A solve (or an average solve) split into cross / F2L / OLL / PLL: one stacked bar, segments in
// --series-1..4 with 2px gaps. Values are in the legend (StageLegend), so color never carries
// them alone; hovering a segment names it too. No hooks, so server pages can use it.
import { formatTime } from "@/lib/format";

export const STAGE_GROUPS = [
  { key: "cross", label: "Cross", color: "var(--series-1)" },
  { key: "f2l", label: "F2L", color: "var(--series-2)" },
  { key: "oll", label: "OLL", color: "var(--series-3)" },
  { key: "pll", label: "PLL", color: "var(--series-4)" },
] as const;
export type StageGroup = (typeof STAGE_GROUPS)[number]["key"];

/** `scale`: the ms the full width stands for (to compare several bars); defaults to this total. */
export function StageBar({ ms, scale, label }: { ms: Record<StageGroup, number>; scale?: number; label: string }) {
  const total = STAGE_GROUPS.reduce((n, g) => n + ms[g.key], 0);
  const width = scale ? Math.min(100, (total / scale) * 100) : 100;
  return (
    <div className="flex h-5 gap-[2px] overflow-hidden rounded" style={{ width: `${width}%` }} role="img" aria-label={label}>
      {STAGE_GROUPS.filter((g) => ms[g.key] > 0).map((g) => (
        <div key={g.key} className="h-full" style={{ flex: `${ms[g.key]} 1 0%`, background: g.color }} title={`${g.label} ${formatTime(ms[g.key])}`} />
      ))}
    </div>
  );
}
