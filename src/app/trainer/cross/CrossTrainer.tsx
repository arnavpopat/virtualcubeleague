"use client";

// Cross trainer (new_docs/SPEC_2.md § 3.4): a full scramble, solve only the cross, then your move
// count against the optimal cross (engine BFS) and the optimal solution. White on the bottom by
// default, or color neutral (best over all six; shows which color was best).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { type Face, applyScramble } from "@/engine";
import { type CrossSolution, bestCross, optimalCross } from "@/engine/crossSolver";
import { FACES, crossSolved } from "@/engine/pieces";
import { formatTime } from "@/lib/format";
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

  const next = useCallback(() => {
    const scr = randomMoveScramble();
    setScramble(scr);
    setResult(null);
    const n = opts.current.neutral;
    surface.current?.startFrom(
      applyScramble(scr),
      (s) => (n ? FACES.some((f) => crossSolved(s, f)) : crossDone(s, CROSS_COLOR)),
      opts.current.inspect,
    );
  }, []);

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
    setHistory((h) => [res, ...h].slice(0, 30));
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
      <header className="flex w-full flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted"><Link className="hover:underline" href="/trainer">Trainer</Link></p>
          <h1 className="text-2xl font-semibold">Cross trainer</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button className={pill(!neutral, "px-3 py-1 text-xs")} aria-pressed={!neutral} onClick={() => setNeutral(false)}>White on bottom</button>
          <button className={pill(neutral, "px-3 py-1 text-xs")} aria-pressed={neutral} onClick={() => setNeutral(true)} data-testid="neutral">Color neutral</button>
          <button className={pill(inspect, "px-3 py-1 text-xs")} aria-pressed={inspect} onClick={() => setInspect(!inspect)}>15s inspection</button>
        </div>
      </header>
      <p className="min-h-6 text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>
      <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} timer="right" />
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
        <p className="text-sm text-muted">
          {neutral ? "Solve any one cross." : "Solve the white cross."} {inspect ? "15 seconds to plan; the timer starts on your first turn." : "The timer starts on your first turn."}
        </p>
      )}
      {history.length > 1 && (
        <section className="w-full max-w-md">
          <h2 className="mb-1 text-sm text-muted">This session</h2>
          <ol className="text-sm tabular-nums">
            {history.map((h, i) => (
              <li key={i} className="flex justify-between border-t border-line py-1">
                <span className="font-mono">{formatTime(h.timeMs)}</span>
                <span>{h.moves} moves <span className="text-muted">(optimal {h.optimal.length})</span></span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
