"use client";

// Cross trainer (new_docs/SPEC_2.md § 3.4): a full scramble, solve only the cross, then your move
// count against the optimal cross (engine BFS) and the optimal solution. White on the bottom by
// default, or color neutral (best over all six; shows which color was best). Esc puts the same
// scramble back.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CubeStage } from "@/components/CubeStage";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { type Face, applyScramble } from "@/engine";
import { type CrossSolution, bestCross, optimalCross } from "@/engine/crossSolver";
import { FACES, crossSolved } from "@/engine/pieces";
import { formatTime } from "@/lib/format";
import { averageOf } from "@/lib/solo/stats";
import { randomMoveScramble } from "@/lib/solo/scramble";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { CROSS_COLOR, crossDone, htmCount } from "@/lib/trainer/sets";
import { recordAttempt } from "@/lib/trainer/useTrainerData";
import { useSettings } from "@/lib/useSettings";
import { btn, pill } from "@/components/ui";

const COLOR_NAMES = ["white", "red", "green", "yellow", "orange", "blue"];

interface Result {
  timeMs: number;
  moves: number;
  optimal: CrossSolution;
}

export function CrossTrainer({ userId }: { userId: string | null }) {
  const { settings } = useSettings();
  const surface = useRef<SolveSurfaceHandle>(null);
  const [neutral, setNeutral] = useState(false);
  const [inspect, setInspect] = useState(true);
  const [scramble, setScramble] = useState("");
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<Result[]>([]);
  const opts = useRef({ neutral, inspect });
  opts.current = { neutral, inspect };

  const begin = useCallback((scr: string) => {
    setResult(null);
    const n = opts.current.neutral;
    surface.current?.startFrom(
      applyScramble(scr),
      (s) => (n ? FACES.some((f) => crossSolved(s, f)) : crossDone(s, CROSS_COLOR)),
      opts.current.inspect,
    );
  }, []);

  const next = useCallback(() => {
    const scr = randomMoveScramble();
    setScramble(scr);
    begin(scr);
  }, [begin]);

  useEffect(() => {
    if (!scramble) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      e.preventDefault();
      begin(scramble);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scramble, begin]);

  useEffect(() => {
    const id = setTimeout(next, 0);
    return () => clearTimeout(id);
  }, [next, neutral, inspect]);

  const onFinish = useCallback((r: SolveResult) => {
    if (r.dnf) {
      setResult(null);
      return;
    }
    const start = applyScramble(scramble);
    const optimal = opts.current.neutral ? bestCross(start) : optimalCross(start, CROSS_COLOR as Face);
    const moves = htmCount(r.log.map((e) => e.m));
    const res = { timeMs: r.client_time_ms, moves, optimal };
    setResult(res);
    setHistory((h) => [res, ...h].slice(0, 100));
    void recordAttempt(userId, {
      case_set: "cross", case_id: opts.current.neutral ? "neutral" : COLOR_NAMES[CROSS_COLOR],
      time_ms: res.timeMs, moves, success: true, optimal: optimal.length,
    });
  }, [scramble, userId]);

  useEffect(() => {
    if (!result) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [result, next]);

  return (
    <div className="flex w-full flex-col items-center gap-5" data-testid="cross-trainer" data-state={result ? "done" : phase}>
      <CubeStage
        top={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <p>
              <Link className="hover:underline" href="/trainer">Trainer</Link>
              {" · "}
              <span className="font-semibold text-fg">Cross trainer</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button className={pill(!neutral, "px-3 py-1 text-xs")} aria-pressed={!neutral} onClick={() => setNeutral(false)}>White on bottom</button>
              <button className={pill(neutral, "px-3 py-1 text-xs")} aria-pressed={neutral} onClick={() => setNeutral(true)} data-testid="neutral">Color neutral</button>
              <button className={pill(inspect, "px-3 py-1 text-xs")} aria-pressed={inspect} onClick={() => setInspect(!inspect)}>15s inspection</button>
            </div>
          </div>
        }
        scramble={<p className="text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>}
        below={
          <>
            {result ? (
              <div className="flex flex-col items-center gap-2 text-center" data-testid="cross-result">
                <p className="text-lg">
                  {formatTime(result.timeMs)} · <span data-testid="cross-moves">{result.moves}</span> moves
                  {" "}vs optimal <strong data-testid="cross-optimal">{result.optimal.length}</strong>
                  {neutral && <> ({COLOR_NAMES[result.optimal.face]} was best)</>}
                </p>
                <p className="font-mono text-sm text-muted" data-testid="cross-solution">
                  {result.optimal.solution.join(" ") || "already solved"}
                </p>
                <button className={btn("accent", "md")} onClick={next} data-testid="cross-next">Next scramble <span className="text-xs opacity-75">(Space)</span></button>
              </div>
            ) : (
              <p className="text-sm text-muted" data-testid="cross-hint">
                {neutral ? "Solve any one cross." : "Solve the white cross."} {inspect ? "15 seconds to plan; the timer starts on your first turn." : "The timer starts on your first turn."} Esc restarts.
              </p>
            )}
          </>
        }
      >
        <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} />
      </CubeStage>
      {history.length > 0 && <SessionSummary history={history} />}
    </div>
  );
}

/** This session: average time (mean, and ao5 / ao12 once there are enough) and moves vs optimal. */
function SessionSummary({ history }: { history: Result[] }) {
  const times = [...history].reverse().map((h) => h.timeMs); // oldest first
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ao = (n: number) => {
    const a = averageOf(times, n);
    return typeof a === "number" ? formatTime(Math.round(a)) : null;
  };
  const tiles = [
    { label: "Crosses", value: String(history.length), id: "count" },
    { label: "Average time", value: formatTime(Math.round(mean(times))), id: "mean" },
    { label: "ao5", value: ao(5) ?? "–", id: "ao5" },
    { label: "ao12", value: ao(12) ?? "–", id: "ao12" },
    { label: "Average moves", value: mean(history.map((h) => h.moves)).toFixed(1), id: "moves" },
    { label: "Average optimal", value: mean(history.map((h) => h.optimal.length)).toFixed(1), id: "optimal" },
  ];
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3" data-testid="cross-session">
      <h2 className="text-sm text-muted">This session</h2>
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.id} className="flex flex-col-reverse rounded-xl border border-line bg-surface px-3 py-2">
            <dt className="text-[11px] text-muted">{t.label}</dt>
            <dd className="font-mono text-base font-semibold tabular-nums" data-testid={`cross-session-${t.id}`}>{t.value}</dd>
          </div>
        ))}
      </dl>
      <ol className="text-sm tabular-nums">
        {history.map((h, i) => (
          <li key={history.length - i} className="flex justify-between border-t border-line py-1">
            <span className="font-mono">{formatTime(h.timeMs)}</span>
            <span>{h.moves} moves <span className="text-muted">(optimal {h.optimal.length})</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}
