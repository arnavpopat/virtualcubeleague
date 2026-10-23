"use client";

// A challenge link: the creator's time to beat, one attempt on their scramble, then the results
// and a side-by-side replay against them.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChallengeButton } from "@/components/ChallengeButton";
import { Replay } from "@/components/Replay";
import { CubeStage } from "@/components/CubeStage";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import type { LogEntry } from "@/engine";
import { formatTime } from "@/lib/format";
import { useKeyboardBlocked } from "@/lib/keyboardRequired";
import { type PendingSubmit, findPending, submitWithRetry } from "@/lib/ranked/pending";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";
import { useSettings } from "@/lib/useSettings";
import { btn, card } from "@/components/ui";

export interface ChallengeSolve {
  id: string;
  user_id: string;
  dnf: boolean;
  time_ms: number | null;
  scramble: string;
  moves: LogEntry[];
}

interface Result {
  rank: number;
  user_id: string;
  name: string;
  is_guest: boolean;
  time_ms: number | null;
  dnf: boolean;
  is_creator: boolean;
}

interface Props {
  code: string;
  creator: { id: string; name: string; timeMs: number };
  expired: boolean;
  attempts: number;
  session: "none" | "guest" | "account";
  me: string | null;
  isCreator: boolean;
  mine: { id: string; deadline_at: string; finished: boolean } | null;
  results: Result[];
  /** The creator's solve, once this viewer may see it. */
  target: ChallengeSolve | null;
  tries: ChallengeSolve[];
}

const ERRORS: Record<string, string> = {
  "cannot take your own challenge": "This is your own challenge. Send the link to someone else.",
  "you have already seen this scramble": "You've already seen this scramble, so you can't take this challenge.",
  "already attempted": "You've already taken this challenge.",
  "challenge expired": "This challenge has expired.",
};
const show = (t: number | null, dnf: boolean) => (dnf || t === null ? "DNF" : formatTime(t));

export function ChallengeClient(p: Props) {
  const router = useRouter();
  const { settings } = useSettings();
  const hydrated = useHydrated();
  const keyboardBlocked = useKeyboardBlocked();
  const surface = useRef<SolveSurfaceHandle>(null);
  const [stage, setStage] = useState<"ready" | "starting" | "solving" | "submitting">("ready");
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [scramble, setScramble] = useState("");
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const done = Boolean(p.mine?.finished);
  const canPlay = !p.isCreator && !p.mine && !p.expired;
  const myTry = p.tries.find((t) => t.user_id === p.me) ?? null;
  // Replay: mine vs the target; the creator picks a challenger (best first).
  const challengers = p.results.filter((r) => !r.is_creator);
  const [pick, setPick] = useState<string | null>(challengers[0]?.user_id ?? null);
  const vs = p.isCreator ? (p.tries.find((t) => t.user_id === pick) ?? null) : myTry;

  const submit = useCallback(async (s: PendingSubmit) => {
    setStage("submitting");
    const res = await submitWithRetry(s);
    setStage("ready");
    if (res.status >= 200 && res.status < 300 || res.status === 409) router.refresh();
    else setMessage(res.error === "not solved" ? "That solve didn't verify." : `Couldn't submit: ${res.error ?? "unknown error"}`);
  }, [router]);

  useEffect(() => {
    if (!p.mine || p.mine.finished || stage !== "ready") return;
    const pending = findPending(p.mine.id);
    if (pending) void submit(pending);
  }, [p.mine, stage, submit]);

  useEffect(() => {
    if (stage !== "solving") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);

  const start = async () => {
    setStage("starting");
    setMessage(null);
    const supabase = createClient();
    if (p.session === "none") {
      const { error } = await supabase.auth.signInAnonymously();
      if (error) {
        setStage("ready");
        setMessage("Couldn't start a guest session. Try again in a moment.");
        return;
      }
    }
    const { data, error } = await supabase.rpc("challenge_start", { p_code: p.code });
    const row = Array.isArray(data) ? data[0] : null;
    if (error || !row) {
      setStage("ready");
      setMessage(ERRORS[error?.message ?? ""] ?? "Couldn't start the challenge.");
      return;
    }
    setParticipantId(row.participant_id);
    setScramble(row.scramble);
    setStage("solving");
    surface.current?.start(row.scramble);
  };

  const onFinish = useCallback((r: SolveResult) => {
    if (!participantId) return;
    void submit(r.dnf ? { participant_id: participantId, dnf: true } : { participant_id: participantId, moves: r.log, inspection_ms: r.inspection_ms });
  }, [participantId, submit]);

  const players = useMemo(() => {
    if (!p.target || !vs) return null;
    const vsName = p.results.find((r) => r.user_id === vs.user_id)?.name ?? "challenger";
    return [
      { label: p.isCreator ? vsName : "you", moves: vs.moves, dnf: vs.dnf },
      { label: p.isCreator ? "you" : p.creator.name, moves: p.target.moves, dnf: p.target.dnf },
    ];
  }, [p.target, vs, p.isCreator, p.results, p.creator.name]);

  const mineResult = p.results.find((r) => r.user_id === p.me && !r.is_creator);
  const beat = mineResult && !mineResult.dnf && mineResult.time_ms !== null && mineResult.time_ms < p.creator.timeMs;
  const solving = stage === "solving" || stage === "submitting";

  const header = (
    <header className="flex flex-col items-center gap-2 text-center" data-testid="challenge">
      <p className="text-sm text-muted">Challenge</p>
      <h1 className="text-3xl font-semibold">
        Beat <span className="font-mono">{p.creator.name}</span>&apos;s <span className="font-mono" data-testid="target-time">{formatTime(p.creator.timeMs)}</span>
      </h1>
      <p className="text-sm text-muted">
        Same scramble, one attempt, unrated. {p.attempts} {p.attempts === 1 ? "attempt" : "attempts"} so far.
        {p.expired && " This challenge has expired."}
      </p>
    </header>
  );

  return (
    <>
      {canPlay || solving ? (
        <>
          <CubeStage
            top={<p>Challenge · beat {p.creator.name}&apos;s {formatTime(p.creator.timeMs)}</p>}
            scramble={<p className="text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>}
            below={
              <>
              {stage === "solving" ? (
                <p className="text-sm text-muted" data-testid="phase" data-phase={phase}>
                  {phase === "inspecting" ? "Inspecting. The timer starts on your first turn." : "Solving…"}
                </p>
              ) : stage === "submitting" ? (
                <p>Submitting your solve…</p>
              ) : (
                <div className="flex flex-col items-center gap-2 text-center">
                  <button onClick={start} disabled={stage === "starting" || !hydrated || keyboardBlocked} className={btn("accent", "lg", "min-w-48")} data-testid="challenge-start">
                    {stage === "starting" ? "Revealing…" : "Take the challenge"}
                  </button>
                  <p className="max-w-sm text-xs text-muted">
                    Start reveals the scramble and begins 15s of inspection. Leaving or refreshing after that makes it a DNF.
                    {p.session === "none" && " No account needed."}
                  </p>
                </div>
              )}
              </>
            }
          >
            <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} />
          </CubeStage>
          {header}
        </>
      ) : header}

      {p.mine && !done && !solving && (
        <p className="text-sm text-muted" data-testid="challenge-unfinished">
          You started this challenge but didn&apos;t finish. It counts as a DNF at {new Date(p.mine.deadline_at).toLocaleTimeString()}.{" "}
          <button className="link" onClick={() => submit({ participant_id: p.mine!.id, dnf: true })}>Record the DNF now</button>
        </p>
      )}

      {done && mineResult && (
        <p className="text-2xl font-semibold" data-testid="challenge-outcome">
          {beat ? `You beat ${p.creator.name}` : mineResult.dnf ? "DNF" : `${p.creator.name} wins this one`}
          <span className="ml-2 font-mono text-muted">{show(mineResult.time_ms, mineResult.dnf)}</span>
        </p>
      )}
      {message && <p className="text-sm text-danger" data-testid="challenge-error">{message}</p>}

      <section className={`${card} w-full max-w-md p-5`}>
        <h2 className="mb-2 text-lg">Results</h2>
        <ol className="text-sm tabular-nums" data-testid="challenge-results">
          {p.results.map((r) => (
            <li
              key={`${r.user_id}-${r.is_creator}`}
              className={`flex items-center justify-between gap-3 border-t border-line py-2 first:border-t-0 ${r.user_id === p.me ? "font-semibold" : ""}`}
            >
              <span className="flex items-center gap-2">
                <span className="w-6 text-muted">{r.rank}</span>
                {p.isCreator && !r.is_creator ? (
                  <button className="hover:underline" onClick={() => setPick(r.user_id)}>{r.name}</button>
                ) : (
                  <span className={r.is_guest ? "text-muted" : "font-mono"}>{r.name}</span>
                )}
                {r.is_creator && <span className="rounded border border-line-strong px-1.5 text-xs text-muted">target</span>}
              </span>
              <span className="font-mono">{show(r.time_ms, r.dnf)}</span>
            </li>
          ))}
        </ol>
      </section>

      {players && p.target && <Replay key={vs?.id} scramble={p.target.scramble} players={players} settings={settings} />}
      {done && myTry && !myTry.dnf && <ChallengeButton solveId={myTry.id} label="Challenge someone else with this scramble" />}
    </>
  );
}
