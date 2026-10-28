// The key for StageBar: each stage group's color and name, and its time when given.
import { formatTime } from "@/lib/format";
import { STAGE_GROUPS, type StageGroup } from "./StageBar";

export function StageLegend({ ms }: { ms?: Record<StageGroup, number> }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {STAGE_GROUPS.map((g) => (
        <li key={g.key} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: g.color }} />
          <span className="text-muted">{g.label}</span>
          {ms && <span className="font-mono tabular-nums">{formatTime(ms[g.key])}</span>}
        </li>
      ))}
    </ul>
  );
}
