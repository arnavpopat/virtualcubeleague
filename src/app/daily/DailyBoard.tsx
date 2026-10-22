// A Daily leaderboard. Rank, average and best are public all day; per-attempt times appear once
// the viewer has finished (or the day is over), since the server only sends them then.
import Link from "next/link";
import type { BoardRow } from "@/lib/daily/data";
import { type DailyKind, showAttempt, wcaList } from "@/lib/daily/results";
import { formatTime } from "@/lib/format";

interface Props {
  kind: DailyKind;
  number: number;
  rows: BoardRow[];
  me?: string;
  /** Show only the first n rows (overview cards). */
  limit?: number;
}

export function DailyBoard({ kind, number, rows, me, limit }: Props) {
  const shown = limit ? rows.slice(0, limit) : rows;
  if (!rows.length) return <p className="py-4 text-sm text-muted" data-testid="daily-board-empty">Nobody has played yet. Be the first.</p>;
  // Compact (overview cards): no per-attempt times column.
  const anyTimes = kind === "comp" && !limit && shown.some((r) => r.times);
  return (
    <table className="w-full table-auto text-sm tabular-nums" data-testid={`daily-board-${kind}`}>
      <thead>
        <tr className="text-left text-muted">
          <th className="py-2 pr-2 font-normal">#</th>
          <th className="font-normal">Player</th>
          {kind === "comp" ? (
            <>
              <th className="pl-3 text-right font-normal">Ao5</th>
              <th className="hidden pl-3 text-right font-normal sm:table-cell">Best</th>
              {anyTimes && <th className="hidden pl-4 text-left font-normal md:table-cell">Times</th>}
            </>
          ) : (
            <th className="pl-3 text-right font-normal">Time</th>
          )}
        </tr>
      </thead>
      <tbody>
        {shown.map((r) => (
          <tr key={r.user_id} className={`border-t border-line ${r.user_id === me ? "font-semibold" : ""}`} data-me={r.user_id === me || undefined} data-user={r.user_id}>
            <td className="py-2 pr-2 text-muted">{r.rank}</td>
            <td>
              <Link className="hover:underline" href={`/daily/${kind}/${number}/${r.user_id}`}>
                <span className={`inline-block max-w-[9rem] truncate align-bottom sm:max-w-[16rem] ${r.is_guest ? "text-muted" : "font-mono"}`}>{r.name}</span>
              </Link>
            </td>
            {kind === "comp" ? (
              <>
                <td className="pl-3 text-right font-mono">
                  {r.complete ? (r.ao5_ms === null ? "DNF" : formatTime(r.ao5_ms)) : <span className="text-muted">{r.attempts}/5</span>}
                </td>
                <td className="hidden pl-3 text-right font-mono sm:table-cell">{r.best_ms === null ? "DNF" : formatTime(r.best_ms)}</td>
                {anyTimes && (
                  <td className="hidden whitespace-nowrap pl-4 font-mono text-xs text-muted md:table-cell">
                    {r.times ? wcaList(r.times).map((t) => t.text).join("  ") : ""}
                  </td>
                )}
              </>
            ) : (
              <td className="pl-3 text-right font-mono">{showAttempt(r.best_ms)}</td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
