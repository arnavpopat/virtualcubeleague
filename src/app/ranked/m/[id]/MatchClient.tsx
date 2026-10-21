"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { RatingDelta } from "@/components/RatingDelta";
import { Replay, type ReplayPlayer } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import { formatTime } from "@/lib/format";
import type { MatchRow } from "@/lib/ranked/data";
import { enqueueRanked } from "@/lib/ranked/enqueue";
import { type PendingSubmit, type SubmitResponse, findPending, submitWithRetry } from "@/lib/ranked/pending";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { createClient } from "@/lib/supabase/client";
import { useKeyboardBlocked } from "@/lib/keyboardRequired";
import { useHydrated } from "@/lib/useHydrated";
import { useSettings } from "@/lib/useSettings";

export interface SolveView {
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  tps: number | null;
  scramble?: string;
  moves?: LogEntry[];
}

interface Props {
  myUsername: string | null;
  userId: string;
  match: MatchRow;
  mine: SolveView | null;
  theirs: SolveView | null;
}

const DEADLINE_MS = 10 * 60 * 1000;
const showTime = (s: SolveView | null) => (s === null ? "–" : s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms));

export function MatchClient({ myUsername, userId, match, mine, theirs }: Props) {
  const router = useRouter();
  const { settings } = useSettings();
  const hydrated = useHydrated();
  const keyboardBlocked = useKeyboardBlocked(); // Start on a phone would only end in a DNF
  const surface = useRef<SolveSurfaceHandle>(null);
  const [participantId, setParticipantId] = useState<string | null>(match.my_participant_id);
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [stage, setStage] = useState<"ready" | "starting" | "solving" | "submitting" | "submitted" | "error">("ready");
  const [submitted, setSubmitted] = useState<SubmitResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scramble, setScramble] = useState("");

  const open = match.status === "open" || match.status === "both_claimed";
  const finished = Boolean(match.my_finished_at) || submitted?.solve !== undefined;
  const abandoned = open && match.my_started_at && !match.my_finished_at && stage === "ready";

  const submit = useCallback(async (p: PendingSubmit) => {
    setStage("submitting");
    const res = await submitWithRetry(p);
    if (res.status >= 200 && res.status < 300) {
      setSubmitted(res);
      setStage("submitted");
      router.refresh();
    } else if (res.status === 409) {
      setStage("submitted");
      router.refresh();
    } else {
      setStage("error");
      setMessage(res.error === "not solved" ? "That solve didn't verify." : `Couldn't submit: ${res.error ?? "unknown error"}`);
    }
  }, [router]);

  // Left mid-submit (refresh, crash): finish the stored submission.
  useEffect(() => {
    if (!abandoned || !match.my_participant_id) return;
    const pending = findPending(match.my_participant_id);
    if (pending) void submit(pending);
  }, [abandoned, match.my_participant_id, submit]);

  // Waiting on the opponent: poll until the match resolves.
  useEffect(() => {
    if (!open || !finished) return;
    const id = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 5000);
    return () => clearInterval(id);
  }, [open, finished, router]);

  // Leaving mid-solve forfeits it.
  useEffect(() => {
    if (stage !== "solving") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [stage]);

  const start = async () => {
    setStage("starting");
    const { data, error } = await createClient().rpc("match_start", { p_match: match.id });
    const row = Array.isArray(data) ? data[0] : null;
    if (error || !row) {
      setStage("error");
      setMessage(error?.message === "already started" ? "You already started this match." : "Couldn't start the match.");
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

  const [shared, setShared] = useState<string | null>(null);
  const share = async () => {
    if (!myUsername) return;
    const url = `${location.origin}/share/${match.id}/${myUsername}`;
    if (navigator.share) {
      await navigator.share({ url, title: "My VirtualCubeLeague result" }).catch(() => undefined);
    } else {
      await navigator.clipboard?.writeText(url);
      setShared("Link copied");
    }
  };

  const playAnother = async () => {
    const r = await enqueueRanked();
    if ("error" in r) setMessage(r.error);
    else router.push(`/ranked/m/${r.id}`);
  };

  const opponentName = match.opponent?.username ?? null;
  // Once this page has started a solve, the cube (with its final time) stays up
  // through submitting and the result. Revisiting a finished match shows no cube.
  const solvedHere = stage === "solving" || stage === "submitting" || stage === "submitted";
  const resolved = match.status === "resolved";
  // Once resolved, the live cube hands over to the replay (which opens on the final position).
  const showCube = !resolved && (solvedHere || (open && !finished && !abandoned));
  const replayScramble = mine?.scramble ?? theirs?.scramble;
  const replayPlayers = useMemo<ReplayPlayer[]>(() => [
    { label: "you", moves: mine?.moves ?? [], dnf: mine?.dnf ?? true },
    { label: match.opponent?.username ?? "opponent", moves: theirs?.moves ?? [], dnf: theirs?.dnf ?? true },
  ], [mine, theirs, match.opponent?.username]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-8" data-testid="match" data-status={match.status}>
      <p className="text-sm text-neutral-500">
        Ranked · {opponentName ? `vs ${opponentName}` : match.status === "open" ? "opponent not found yet" : ""}
      </p>

      {showCube && (
        <>
          <p className="min-h-6 text-center font-mono text-sm text-neutral-500" data-testid="scramble">{scramble}</p>
          <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} timer="right" />
          {stage === "ready" || stage === "starting" ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <button
                onClick={start} disabled={stage === "starting" || !hydrated || keyboardBlocked} data-testid="start"
                className="rounded-lg bg-neutral-900 px-8 py-3 font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-black"
              >
                {stage === "starting" ? "Revealing…" : "Start"}
              </button>
              <p className="max-w-sm text-xs text-neutral-500">
                Start reveals the scramble and begins 15s of inspection. If you leave or refresh after that, the solve counts as a DNF.
              </p>
            </div>
          ) : stage === "solving" && (
            <p className="text-sm text-neutral-500" data-testid="phase" data-phase={phase}>
              {phase === "inspecting" && "Inspecting. The timer starts on your first turn."}
              {phase === "solving" && "Solving…"}
            </p>
          )}
        </>
      )}

      {stage === "submitting" && <p data-testid="submitting">Submitting your solve…</p>}

      {abandoned && (
        <div className="flex flex-col items-center gap-3 text-center" data-testid="abandoned">
          <p>You started this match but didn&apos;t finish the solve.</p>
          <p className="text-sm text-neutral-500">
            It counts as a DNF at {new Date(new Date(match.my_started_at!).getTime() + DEADLINE_MS).toLocaleTimeString()}.
          </p>
          <button className="text-sm underline" onClick={() => participantId && submit({ participant_id: participantId, dnf: true })}>
            Record the DNF now
          </button>
        </div>
      )}

      {open && finished && (
        <div className="flex flex-col items-center gap-3 text-center" data-testid="waiting">
          {!showCube && <p className="font-mono text-4xl">{showTime(mine ?? submitted?.solve ?? null)}</p>}
          <p className="text-neutral-500">
            {match.status === "open" ? "Waiting for an opponent to play this scramble." : `${opponentName ?? "Your opponent"} hasn't finished yet.`}
            {" "}The result will show up here and on your Ranked page.
          </p>
          <button onClick={playAnother} className="rounded border border-neutral-500/40 px-4 py-2" data-testid="play-another">Play another</button>
        </div>
      )}

      {match.status === "resolved" && (
        <div className="flex flex-col items-center gap-4 text-center" data-testid="result">
          <p className="text-3xl font-semibold" data-testid="outcome">
            {match.winner === null ? "Draw" : match.winner === userId ? "You won" : "You lost"}
          </p>
          <div className="grid grid-cols-2 gap-x-10 gap-y-1 font-mono">
            <span className="text-sm text-neutral-500">you</span>
            <span className="text-sm text-neutral-500">{opponentName ?? "opponent"}</span>
            <span className="text-2xl" data-testid="my-time">{showTime(mine)}</span>
            <span className="text-2xl" data-testid="their-time">{showTime(theirs)}</span>
          </div>
          {match.delta && (
            <p className="font-mono" data-testid="rating-change">
              {Math.round(match.delta.before)} → {Math.round(match.delta.after)} (<RatingDelta before={match.delta.before} after={match.delta.after} />)
            </p>
          )}
          {replayScramble && <Replay scramble={replayScramble} players={replayPlayers} settings={settings} />}
          {myUsername && match.delta && (
            <button onClick={share} className="text-sm underline" data-testid="share-result">
              {shared ?? "Share result"}
            </button>
          )}
          <button onClick={playAnother} className="rounded border border-neutral-500/40 px-4 py-2" data-testid="play-another">Play another</button>
        </div>
      )}

      {match.status === "bye" && <p>Nobody claimed this match within 24 hours, so it ended as a bye.</p>}
      {match.status === "cancelled" && <p>This match was cancelled before the scramble was revealed.</p>}
      {message && <p className="text-sm text-red-500" data-testid="match-error">{message}</p>}
    </div>
  );
}
