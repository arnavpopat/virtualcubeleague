import { type SoloSolve, averageOf, best } from "@/lib/solo/stats";
import { formatTime } from "@/lib/format";

const show = (v: number | "DNF" | null) => (v === null ? "–" : v === "DNF" ? "DNF" : formatTime(v));

export function SessionStats({ times, onClear }: { times: SoloSolve[]; onClear: () => void }) {
  const values = times.map((t) => t.time);
  return (
    <aside className="flex flex-col gap-4 text-sm" data-testid="stats">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono">
        <dt className="text-neutral-500">solves</dt><dd>{times.length}</dd>
        <dt className="text-neutral-500">best</dt><dd>{show(best(values))}</dd>
        <dt className="text-neutral-500">ao5</dt><dd>{show(averageOf(values, 5))}</dd>
        <dt className="text-neutral-500">ao12</dt><dd>{show(averageOf(values, 12))}</dd>
      </dl>
      <ol className="max-h-80 overflow-y-auto font-mono" reversed>
        {[...times].reverse().slice(0, 100).map((t) => (
          <li key={t.at} className="flex justify-between border-b border-neutral-500/20 py-0.5">
            <span>{t.time === null ? "DNF" : formatTime(t.time)}</span>
            <span className="text-neutral-500">{t.tps.toFixed(1)} tps</span>
          </li>
        ))}
      </ol>
      {times.length > 0 && (
        <button onClick={onClear} className="self-start text-xs text-neutral-500 underline">
          Clear session
        </button>
      )}
    </aside>
  );
}
