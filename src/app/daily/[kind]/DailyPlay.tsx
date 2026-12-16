"use client";

// Playing today's Daily Scramble (1 attempt, guests welcome) or Daily Comp (5 attempts, Ao5,
// account required). Start reveals one scramble at a time (a commitment, like ranked); the
// solve is verified by /api/solve/submit. An attempt left unfinished becomes a DNF when the
// next one starts, or at its deadline.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { CubeStage } from "@/components/CubeStage";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import type { MyAttempt } from "@/lib/daily/data";
import {
  type Attempt, type DailyKind, compShareText, ordinal, scrambleShareText, showAttempt, topPercent, wcaAo5, wcaList,
} from "@/lib/daily/results";
import { formatTime } from "@/lib/format";
import { useKeyboardBlocked } from "@/lib/keyboardRequired";
import { type PendingSubmit, findPending, submitWithRetry } from "@/lib/ranked/pending";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";
import { useSettings } from "@/lib/useSettings";
import { btn, card } from "@/components/ui";
import { ShareButton } from "@/components/ShareButton";
import { ShareBox } from "../ShareBox";

/** Today's event and the viewer's progress on it (see loadDailyPlay). */
export interface DailyPlayData {
  kind: DailyKind;
  event: { id: string; number: number };
  session: "none" | "guest" | "account";
  attempts: MyAttempt[];
  unfinished: { id: string; deadline_at: string; attempt_idx: number | null } | null;
  rank: number | null;
  total: number;
  /** Your ao12 before today (for the share squares); null without 12 solves. */
  ao12: number | null;
  streak: number;
  /** This result's public share page (/share/daily/...), once there is a result. */
  sharePath: string | null;
  board: ReactNode;
}

interface Props extends DailyPlayData {
  /** The page header (title, blurb, countdown): above everything, or under the cube while playing. */
  header: ReactNode;
  title: string;
  /** Other things to do (the landing page's Ranked / Solo): under Start, hidden mid-solve. */
  actions?: ReactNode;
}

export function DailyPlay({ kind, event, session, attempts, unfinished, rank, total, ao12, streak, sharePath, board, header, title, actions }: Props) {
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

  const needed = kind === "comp" ? 5 : 1;
  const done = attempts.length >= needed;
  const times: Attempt[] = attempts.map((a) => (a.dnf ? null : a.time_ms));
  const canPlay = !done && (kind === "scramble" || session === "account");
  const nextNo = attempts.length + (unfinished ? 1 : 0) + 1;

  const submit = useCallback(async (p: PendingSubmit) => {
    setStage("submitting");
    const res = await submitWithRetry(p);
    if (res.status >= 200 && res.status < 300 || res.status === 409) {
      setStage("ready");
      router.refresh();
    } else {
      setStage("ready");
      setMessage(res.error === "not solved" ? "That solve didn't verify." : `Couldn't submit: ${res.error ?? "unknown error"}`);
    }
  }, [router]);

  // Left mid-submit (refresh, crash): finish the stored submission.
  useEffect(() => {
    if (!unfinished || stage !== "ready") return;
    const pending = findPending(unfinished.id);
    if (pending) void submit(pending);
  }, [unfinished, stage, submit]);

  // Leaving mid-solve makes it a DNF.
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
    if (session === "none") {
      // The Daily Scramble needs no account: a guest session, created now (not on page view).
      const { error } = await supabase.auth.signInAnonymously();
      if (error) {
        setStage("ready");
        setMessage("Couldn't start a guest session. Try again in a moment.");
        return;
      }
    }
    const pending = unfinished && findPending(unfinished.id);
    if (pending) await submitWithRetry(pending);
    const { data, error } = await supabase.rpc("daily_start", { p_kind: kind });
    const row = Array.isArray(data) ? data[0] : null;
    if (error || !row) {
      setStage("ready");
      setMessage(error?.message === "already completed" ? "You've already played today." : "Couldn't start. Try again.");
      router.refresh();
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

  const avg = wcaAo5(times);
  const single = attempts[0];
  const shareText = !done ? null : kind === "comp"
    ? compShareText({ number: event.number, times, ao12, rank, total })
    : scrambleShareText({ number: event.number, timeMs: times[0], qtm: single.qtm, tps: single.tps, rank, total });
  const solvingHere = stage === "solving" || stage === "submitting";
  const showCube = canPlay || solvingHere;

  const attemptsRow = kind === "comp" && (
    <ol className="grid w-full max-w-md grid-cols-5 gap-2 text-center" data-testid="attempts">
      {Array.from({ length: 5 }, (_, i) => {
        const a = attempts.find((x) => x.attempt_idx === i);
        const list = done ? wcaList(times) : null;
        return (
          <li key={i} className={`${card} flex flex-col gap-0.5 px-1 py-2 ${i === attempts.length && !done ? "ring-2 ring-accent/40" : ""}`}>
            <span className="text-[11px] text-muted">#{i + 1}</span>
            <span className="font-mono text-sm tabular-nums" data-testid={`attempt-${i}`}>
              {a ? (list ? list[i].text : showAttempt(a.dnf ? null : a.time_ms)) : "–"}
            </span>
          </li>
        );
      })}
    </ol>
  );

  // One line above the cube: which Daily, and for the Comp the attempt and the times so far.
  const context = [
    `${title} #${event.number}`,
    ...(kind === "comp" ? [`attempt ${Math.min(nextNo, 5)} of 5`, ...attempts.map((a) => showAttempt(a.dnf ? null : a.time_ms))] : []),
  ].join(" · ");

  return (
    <div className="flex flex-col items-center gap-6" data-testid="daily-play" data-done={done}>
      {showCube ? (
        <>
          <CubeStage
            top={<p data-testid="daily-context">{context}</p>}
            scramble={<p className="text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>}
            below={
              <>
                {stage === "solving" && (
                  <p className="text-sm text-muted" data-testid="phase" data-phase={phase}>
                    {phase === "inspecting" ? "Inspecting. The timer starts on your first turn." : "Solving…"}
                  </p>
                )}
                {stage === "submitting" && <p data-testid="submitting">Submitting your solve…</p>}

                {canPlay && (stage === "ready" || stage === "starting") && (
                  <div className="flex flex-col items-center gap-2 text-center">
                    {unfinished && (
                      <p className="max-w-md text-sm text-muted" data-testid="unfinished">
                        {kind === "comp"
                          ? `Attempt ${(unfinished.attempt_idx ?? 0) + 1} was left unfinished. It counts as a DNF when you start the next one.`
                          : `You started today's scramble but didn't finish. It counts as a DNF at ${new Date(unfinished.deadline_at).toLocaleTimeString()}.`}
                      </p>
                    )}
                    {kind === "scramble" && unfinished && (
                      <button className="text-sm link" onClick={() => submit({ participant_id: unfinished.id, dnf: true })} data-testid="record-dnf">
                        Record the DNF now
                      </button>
                    )}
                    {(kind === "comp" || !unfinished) && (
                      <button
                        onClick={start} disabled={stage === "starting" || !hydrated || keyboardBlocked} data-testid="daily-start"
                        className={btn("accent", "lg", "min-w-48")}
                      >
                        {stage === "starting" ? "Revealing…" : kind === "comp" ? `Start attempt ${Math.min(nextNo, 5)}` : "Start"}
                      </button>
                    )}
                    <p className="max-w-sm text-xs text-muted" data-testid="start-note">
                      Start reveals the scramble and begins 15s of inspection. Leaving or refreshing after that makes it a DNF.
                    </p>
                  </div>
                )}
                {actions && stage === "ready" && actions}
              </>
            }
          >
            <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} />
          </CubeStage>
          {header}
          {attemptsRow}
        </>
      ) : (
        <>
          {header}
          {actions}
          {attemptsRow}
        </>
      )}

      {kind === "comp" && !done && session !== "account" && (
        <div className={`${card} flex max-w-md flex-col items-center gap-3 p-6 text-center`} data-testid="comp-signin">
          <p>The Daily Comp needs an account: five scrambles, a WCA average, and a place on the day&apos;s leaderboard.</p>
          <Link href="/login?next=/daily/comp" className={btn("primary", "md")}>Sign in or create an account</Link>
        </div>
      )}

      {done && (
        <section className="flex flex-col items-center gap-3 text-center" data-testid="daily-result">
          {kind === "comp" ? (
            <>
              <p className="text-sm text-muted">Your average</p>
              <p className="font-mono text-5xl font-semibold tabular-nums" data-testid="daily-average">
                {avg === null ? "–" : avg === "DNF" ? "DNF" : formatTime(avg)}
              </p>
            </>
          ) : (
            <>
              <p className="font-mono text-5xl font-semibold tabular-nums" data-testid="daily-time">{showAttempt(times[0])}</p>
              {single && !single.dnf && (
                <p className="text-sm text-muted">{single.qtm} moves · {(single.tps ?? 0).toFixed(1)} TPS</p>
              )}
            </>
          )}
          {rank && (
            <p className="text-lg" data-testid="daily-rank">
              {ordinal(rank)} of {total} · Top {topPercent(rank, total)}%
            </p>
          )}
          {streak > 1 && <p className="text-sm text-muted" data-testid="daily-streak">{streak}-day streak</p>}
          {shareText && <ShareBox text={shareText} />}
          {sharePath && hydrated && (
            <ShareButton url={`${location.origin}${sharePath}`} imageUrl={`${sharePath}/opengraph-image`} label="Share link" />
          )}
          {session === "guest" && kind === "scramble" && (
            <p className="max-w-sm text-sm" data-testid="guest-cta">
              <Link className="link" href="/login?next=/daily/comp">Sign up</Link> to keep your streak and play today&apos;s Daily Comp.
            </p>
          )}
          {kind === "scramble" && session === "account" && (
            <Link href="/daily/comp" className={btn("secondary", "md")}>Play today&apos;s Daily Comp</Link>
          )}
        </section>
      )}

      {message && <p className="text-sm text-danger" data-testid="daily-error">{message}</p>}

      <section className="flex w-full flex-col gap-2">
        <h2 className="text-lg">Today&apos;s leaderboard</h2>
        {!done && kind === "comp" && <p className="text-xs text-muted">Other players&apos; times appear once you&apos;ve finished all five.</p>}
        {board}
      </section>
    </div>
  );
}
