"use client";

// Move log view (new_docs/SPEC_2.md § 2.5, premium): every move with its time, grouped by CFOP
// stage when the solve was analyzed as CFOP; pauses over 300ms highlighted and the longest per
// stage called out; TPS over time; click a move (or the chart) to seek the replay; copy the
// reconstruction. Pages decide on the server whether to render it.
import { useMemo, useState } from "react";
import type { LogEntry } from "@/engine";
import type { StageSplit } from "@/engine/analysis";
import { STAGE_LABEL } from "@/lib/analysis/labels";
import { PAUSE_MS, gaps, reconstruction, rollingTps, stageIndexes } from "@/lib/analysis/moveLog";
import { TpsChart } from "./TpsChart";
import { btn, card } from "./ui";

const SHORT: Record<string, string> = { Cross: "Cross", "Pair 1": "P1", "Pair 2": "P2", "Pair 3": "P3", "Pair 4": "P4", OLL: "OLL", PLL: "PLL" };
const secs = (ms: number) => (ms / 1000).toFixed(2);

export function MoveLog({ scramble, moves, stages, cases, timeMs, qtm, onSeek }: {
  scramble: string;
  moves: LogEntry[];
  /** CFOP stages, or null to list the moves ungrouped. */
  stages: StageSplit[] | null;
  cases: { oll: string | null; pll: string | null };
  timeMs: number;
  qtm: number;
  onSeek: (t: number) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);

  const view = useMemo(() => {
    const gap = gaps(moves);
    const idx = stages ? stageIndexes(moves, stages) : moves.map(() => 0);
    const groups = (stages ?? [null]).map((s, k) => {
      const members = moves.map((_, i) => i).filter((i) => idx[i] === k);
      const longest = members.reduce<number | null>((b, i) => (gap[i] > PAUSE_MS && (b === null || gap[i] > gap[b]) ? i : b), null);
      return { title: s ? STAGE_LABEL[s.stage] : "Moves", stage: s, members, longest };
    });
    const boundaries = (stages ?? []).slice(0, -1).filter((s) => s.moves > 0).map((s) => ({ t: s.end_ms, label: SHORT[STAGE_LABEL[s.stage]] }));
    return { gap, groups, boundaries, tps: rollingTps(moves) };
  }, [moves, stages]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reconstruction(scramble, moves, stages, cases, { timeMs, qtm }));
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };

  const seek = (i: number) => {
    setSelected(i);
    onSeek(moves[i].t);
  };

  return (
    <section className={`${card} flex w-full flex-col gap-4 p-5`} data-testid="move-log">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Move log</h2>
        <span className="flex items-center gap-2">
          {copied && <span className="text-xs text-muted" role="status">{copied === "ok" ? "Copied" : "Couldn't copy"}</span>}
          <button className={btn("secondary", "sm")} onClick={copy} data-testid="copy-reconstruction">Copy reconstruction</button>
        </span>
      </header>
      <TpsChart points={view.tps} boundaries={view.boundaries} onSeek={onSeek} />
      <p className="text-xs text-muted">
        Each move shows when it happened. <span className="rounded bg-accent/15 px-1">Highlighted</span> moves came after a pause over {PAUSE_MS}ms (the gap is shown). Click a move to see it in the replay.
      </p>
      {view.groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1.5" data-testid="move-group">
          <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold">{g.title}</span>
            {g.stage && <span className="text-muted">{g.stage.moves ? `${secs(g.stage.duration_ms)}s · ${g.stage.moves} moves` : "skip"}</span>}
            {g.longest !== null && <span className="text-muted">· longest pause {secs(view.gap[g.longest])}s</span>}
          </h3>
          {g.members.length > 0 && (
            <ol className="flex flex-wrap gap-1">
              {g.members.map((i) => {
                const pause = view.gap[i] > PAUSE_MS;
                return (
                  <li key={i}>
                    <button
                      onClick={() => seek(i)} data-testid="move" data-pause={pause || undefined}
                      title={`${moves[i].m} at ${secs(moves[i].t)}s, ${secs(view.gap[i])}s after the previous move`}
                      className={`flex min-w-11 flex-col items-center rounded-lg border px-1.5 py-0.5 leading-tight transition-colors ${
                        selected === i ? "border-fg bg-fg text-bg" : pause ? "border-accent/40 bg-accent/15 hover:bg-accent/25" : "border-line hover:bg-surface-2"
                      } ${g.longest === i && selected !== i ? "ring-2 ring-accent" : ""}`}
                    >
                      <span className="font-mono text-sm font-semibold">{moves[i].m}</span>
                      <span className={`font-mono text-[10px] tabular-nums ${selected === i ? "" : "text-muted"}`}>{secs(moves[i].t)}</span>
                      {pause && <span className="font-mono text-[10px] tabular-nums">+{secs(view.gap[i])}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ))}
    </section>
  );
}
