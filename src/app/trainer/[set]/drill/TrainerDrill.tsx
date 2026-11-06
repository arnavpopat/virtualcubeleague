"use client";

// Drill mode (new_docs/SPEC_2.md § 3.4): the chosen cases in random order (no repeats until the
// pool runs out), each from its drill state; the timer starts on the first turn; done when the
// case is solved. Then time and moves, the algorithm, and on to the next one. Esc puts the same
// case back the way it started (nothing recorded), during a case or after one to retry it.
// Smart mode (premium; the page decides on the server whether to offer it) picks each case
// weighted toward your slow, failed and learning ones instead.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CubeStage } from "@/components/CubeStage";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { type CubeState, qtm } from "@/engine";
import type { Case } from "@/engine/cases/types";
import { formatTime } from "@/lib/format";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { type CaseSetId, Pool, SETS, drillDone, drillState } from "@/lib/trainer/sets";
import { smartWeights, weightedPick } from "@/lib/trainer/smart";
import { EMPTY, failRate, recordAttempt, useTrainerData } from "@/lib/trainer/useTrainerData";
import { useSettings } from "@/lib/useSettings";
import { btn, pill } from "@/components/ui";

interface Done {
  c: Case;
  timeMs: number;
  moves: number;
  success: boolean;
}

export function TrainerDrill({ set, ids, userId, premium }: { set: CaseSetId; ids: string[]; userId: string | null; premium: boolean }) {
  const { settings } = useSettings();
  const { stats, addAttempt } = useTrainerData(set, userId);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const surface = useRef<SolveSurfaceHandle>(null);
  const cases = useMemo(() => SETS[set].cases.filter((c) => ids.includes(c.id)), [set, ids]);
  const pool = useMemo(() => new Pool(cases), [cases]);
  const [current, setCurrent] = useState<Case | null>(null);
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [last, setLast] = useState<Done | null>(null);
  const [history, setHistory] = useState<Done[]>([]);
  const [showAlg, setShowAlg] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [auto, setAuto] = useState(true);
  const [smart, setSmart] = useState(false);
  const startState = useRef<CubeState | null>(null);
  const currentId = useRef<string | undefined>(undefined);

  const algFor = (c: Case) => stats.get(c.id)?.alg ?? c.algs[0];

  const next = useCallback(() => {
    let c: Case;
    if (smart && premium) {
      const of = (id: string) => statsRef.current.get(id) ?? EMPTY;
      const drilled = cases.map((x) => x.id);
      const weights = smartWeights(drilled, (id) => ({ mean: of(id).ao12, failRate: failRate(of(id)), learning: of(id).status === "learning" }));
      const id = weightedPick(drilled, weights, Math.random, currentId.current);
      c = cases.find((x) => x.id === id)!;
    } else {
      c = pool.next();
    }
    currentId.current = c.id;
    setCurrent(c);
    setLast(null);
    startState.current = drillState(set, c);
    surface.current?.startFrom(startState.current, (s) => drillDone(set, s), inspect);
  }, [pool, set, inspect, smart, premium, cases]);

  const restart = useCallback(() => {
    if (!startState.current) return;
    setLast(null);
    surface.current?.startFrom(startState.current, (s) => drillDone(set, s), inspect);
  }, [set, inspect]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      e.preventDefault();
      restart();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [restart]);

  // First case once the surface is mounted.
  useEffect(() => {
    const id = setTimeout(next, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback((d: Done) => {
    setLast(d);
    setHistory((h) => [d, ...h].slice(0, 50));
    addAttempt(d.c.id, d.timeMs, d.success);
    void recordAttempt(userId, { case_set: set, case_id: d.c.id, time_ms: d.timeMs, moves: d.moves, success: d.success });
  }, [userId, set, addAttempt]);

  const onFinish = useCallback((r: SolveResult) => {
    if (!current) return;
    finish({ c: current, timeMs: r.dnf ? 0 : r.client_time_ms, moves: r.log.reduce((n, e) => n + qtm(e.m), 0), success: !r.dnf });
  }, [current, finish]);

  // Auto-advance after a success; Space for the next case any time after one ends.
  useEffect(() => {
    if (!last) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    const id = auto && last.success ? setTimeout(next, 1500) : undefined;
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(id);
    };
  }, [last, auto, next]);

  return (
    <div className="flex w-full flex-col items-center gap-5" data-testid="drill" data-case={current?.id ?? ""} data-smart={smart && premium} data-state={last ? "done" : phase}>
      <CubeStage
        top={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <p>
              <Link className="hover:underline" href={`/trainer/${set}`}>{SETS[set].title} trainer</Link>
              {" · "}
              <span className="font-semibold text-fg" data-testid="drill-case">{last || showAlg ? current?.name : `${SETS[set].title} drill`}</span>
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button className={pill(showAlg, "px-3 py-1 text-xs")} aria-pressed={showAlg} onClick={() => setShowAlg(!showAlg)}>Show alg</button>
              <button className={pill(inspect, "px-3 py-1 text-xs")} aria-pressed={inspect} onClick={() => setInspect(!inspect)}>15s inspection</button>
              <button className={pill(auto, "px-3 py-1 text-xs")} aria-pressed={auto} onClick={() => setAuto(!auto)}>Auto-advance</button>
              {premium ? (
                <button
                  className={pill(smart, "px-3 py-1 text-xs")} aria-pressed={smart} onClick={() => setSmart(!smart)} data-testid="smart-toggle"
                  title="Pick cases weighted toward the ones you're slow at, fail, or are learning"
                >
                  Smart
                </button>
              ) : (
                <Link className={pill(false, "px-3 py-1 text-xs")} href="/premium" data-testid="smart-locked">Smart · Premium</Link>
              )}
            </div>
          </div>
        }
        scramble={<p className="text-center font-mono text-sm" data-testid="drill-alg">{current && (showAlg || last) ? algFor(current) : ""}</p>}
        below={
          <>
            {last ? (
              <div className="flex flex-col items-center gap-2 text-center" data-testid="drill-result" data-success={last.success}>
                <p className="text-lg">
                  {last.success ? <>{formatTime(last.timeMs)} · {last.moves} moves</> : "DNF"} <span className="text-muted">· {last.c.name}</span>
                </p>
                <button className={btn("accent", "md")} onClick={next} data-testid="drill-next">Next case <span className="text-xs opacity-75">(Space)</span></button>
                <p className="text-xs text-muted">Esc to try this case again</p>
              </div>
            ) : (
              <p className="text-sm text-muted" data-testid="drill-hint">
                {phase === "solving" ? "Solving…" : inspect ? "Inspecting. The timer starts on your first turn." : "The timer starts on your first turn."}{" "}
                Esc restarts the case.
              </p>
            )}
          </>
        }
      >
        <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} />
      </CubeStage>

      {history.length > 0 && (
        <section className="w-full max-w-md">
          <h2 className="mb-1 text-sm text-muted">This session ({history.length})</h2>
          <ol className="text-sm tabular-nums" data-testid="drill-history">
            {history.map((h, i) => (
              <li key={i} className="flex justify-between border-t border-line py-1">
                <span>{h.c.name}</span>
                <span className="font-mono">{h.success ? `${formatTime(h.timeMs)} · ${h.moves}` : "DNF"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!userId && <p className="text-xs text-muted"><Link className="link" href={`/login?next=/trainer/${set}`}>Sign in</Link> to save your times.</p>}
    </div>
  );
}
