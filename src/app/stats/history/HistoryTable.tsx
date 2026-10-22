"use client";

// Every solve: filter by mode, date range and DNF; sort; page through; export as CSV.
import Link from "next/link";
import { useMemo, useState } from "react";
import { solvesCsv } from "@/lib/stats/csv";
import { useMySolves } from "@/lib/stats/useMySolves";
import { formatTime } from "@/lib/format";
import { btn, input, select } from "@/components/ui";
import { type ModeChoice, ModeFilter } from "../ModeFilter";

const PAGE = 100;
type Sort = "new" | "old" | "fast" | "slow";

export function HistoryTable({ userId }: { userId: string }) {
  const { solves, error } = useMySolves(userId);
  const [mode, setMode] = useState<ModeChoice>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dnfs, setDnfs] = useState(true);
  const [sort, setSort] = useState<Sort>("new");
  const [page, setPage] = useState(0);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: solves?.length ?? 0 };
    for (const s of solves ?? []) c[s.mode] = (c[s.mode] ?? 0) + 1;
    return c;
  }, [solves]);

  const rows = useMemo(() => {
    if (!solves) return [];
    const lo = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
    const hi = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
    const r = solves.filter((s) => {
      const t = new Date(s.created_at).getTime();
      return (mode === "all" || s.mode === mode) && t >= lo && t <= hi && (dnfs || !s.dnf);
    });
    const time = (s: (typeof r)[number]) => (s.dnf || s.time_ms === null ? Infinity : s.time_ms);
    if (sort === "new") r.reverse();
    if (sort === "fast") r.sort((a, b) => time(a) - time(b));
    if (sort === "slow") r.sort((a, b) => time(b) - time(a));
    return r;
  }, [solves, mode, from, to, dnfs, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const p = Math.min(page, pages - 1);
  const download = () => {
    const blob = new Blob([solvesCsv(rows)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vcl-solves-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  if (error) return <p className="text-danger">{error}</p>;
  if (!solves) return <p className="text-muted">Loading your solves…</p>;
  return (
    <div className="flex flex-col gap-4" data-testid="history">
      <ModeFilter value={mode} onChange={(m) => { setMode(m); setPage(0); }} counts={counts} />
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">From</span>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">To</span>
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted">Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={select} aria-label="Sort">
            <option value="new">Newest first</option>
            <option value="old">Oldest first</option>
            <option value="fast">Fastest first</option>
            <option value="slow">Slowest first</option>
          </select>
        </label>
        <label className="flex h-10 items-center gap-2">
          <input type="checkbox" checked={dnfs} onChange={(e) => { setDnfs(e.target.checked); setPage(0); }} />
          Include DNFs
        </label>
        <button onClick={download} disabled={!rows.length} className={btn("secondary", "md", "ml-auto")} data-testid="export-csv">
          Export CSV ({rows.length})
        </button>
      </div>
      {!rows.length ? (
        <p className="py-6 text-center text-muted">No solves match.</p>
      ) : (
        <table className="w-full text-sm tabular-nums" data-testid="history-table">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-2 font-normal">When</th>
              <th className="font-normal">Mode</th>
              <th className="text-right font-normal">Time</th>
              <th className="hidden text-right font-normal sm:table-cell">Moves</th>
              <th className="hidden text-right font-normal sm:table-cell">TPS</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(p * PAGE, (p + 1) * PAGE).map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="py-1.5"><Link className="hover:underline" href={`/stats/solve/${s.id}`}>{new Date(s.created_at).toLocaleString()}</Link></td>
                <td className="capitalize text-muted">{s.mode}</td>
                <td className="text-right font-mono">{s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms)}</td>
                <td className="hidden text-right font-mono sm:table-cell">{s.qtm || "–"}</td>
                <td className="hidden text-right font-mono sm:table-cell">{s.tps?.toFixed(2) ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm">
          <button className={btn("ghost", "sm")} disabled={p === 0} onClick={() => setPage(p - 1)}>← Newer</button>
          <span className="text-muted">Page {p + 1} of {pages}</span>
          <button className={btn("ghost", "sm")} disabled={p >= pages - 1} onClick={() => setPage(p + 1)}>Older →</button>
        </nav>
      )}
    </div>
  );
}
