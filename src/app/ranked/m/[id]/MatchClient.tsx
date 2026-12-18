"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlayerLink } from "@/components/PlayerLink";
import { SupporterBadge } from "@/components/SupporterBadge";
import { CubeStage } from "@/components/CubeStage";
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
import { Crown } from "@/components/icons";
import { btn } from "@/components/ui";
import { ChallengeButton } from "@/components/ChallengeButton";
import { ShareButton } from "@/components/ShareButton";
import { GhostResult } from "./GhostResult";

export interface SolveView {
  id?: string;
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  tps: number | null;
  scramble?: string;
  moves?: LogEntry[];
}

/** The solve this match compares me against when no real opponent was around. */
export interface GhostView {
  username: string;
  /** The ghost player's username for a profile link; null for a deleted player. */
  profile: string | null;
  rating: number;
  solve: SolveView;
}

interface Props {
  myUsername: string | null;
  userId: string;
  match: MatchRow;
  mine: SolveView | null;
  theirs: SolveView | null;
  /** Known once I've finished my solve. */
  ghost: GhostView | null;
}

const DEADLINE_MS = 10 * 60 * 1000;
const showTime = (s: SolveView | null) => (s === null ? "–" : s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms));

export function MatchClient({ myUsername, userId, match, mine, theirs, ghost }: Props) {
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

  const sharePath = myUsername ? `/share/${match.id}/${myUsername}` : null;

  const playAnother = async () => {
    const r = await enqueueRanked();
    if ("error" in r) setMessage(r.error);
    else router.push(`/ranked/m/${r.id}`);
  };

  // Resolved one-sided against the ghost (nobody claimed it in 24h): the ghost is the opponent.
  const vsGhost = match.resolved_vs_ghost && ghost !== null;
  const ghostLabel = ghost ? `${ghost.username}'s ghost` : null;
  const opponentName = vsGhost ? ghostLabel : (match.opponent?.username ?? null);
  const opponentSolve = vsGhost ? ghost!.solve : theirs;
  // Once this page has started a solve, the cube (with its final time) stays up
  // through submitting and the result. Revisiting a finished match shows no cube.
  const solvedHere = stage === "solving" || stage === "submitting" || stage === "submitted";
  const resolved = match.status === "resolved";
  // Once resolved (or the ghost result is in), the live cube hands over to the replay.
  const showCube = !resolved && !(finished && ghost) && (solvedHere || (open && !finished && !abandoned));
  const replayScramble = mine?.scramble ?? opponentSolve?.scramble ?? ghost?.solve.scramble;
  // Against the ghost (instant result, or resolved vs the ghost) the replay is you vs the ghost.
  const replayVs = resolved && !vsGhost ? { label: opponentName ?? "opponent", solve: theirs } : ghost && { label: ghostLabel!, solve: ghost.solve };
  const replayPlayers = useMemo<ReplayPlayer[]>(() => [
    { label: "you", moves: mine?.moves ?? [], dnf: mine?.dnf ?? true },
    { label: replayVs?.label ?? "opponent", moves: replayVs?.solve?.moves ?? [], dnf: replayVs?.solve?.dnf ?? true },
  ], [mine, replayVs?.label, replayVs?.solve]);
  const context = `Ranked · ${opponentName ? `vs ${opponentName}` : match.status === "open" ? (ghostLabel ? `vs ${ghostLabel}` : "opponent not found yet") : ""}`;
  const outcome = match.outcome ?? (match.winner === null ? "draw" : match.winner === userId ? "win" : "loss");
  // Finished, no ghost, nobody to compare with yet.
  const waiting = open && finished && !(ghost && mine);
  const waitingText = (
    <>
      {match.status === "open" ? "Waiting for an opponent to play this scramble." : `${opponentName ?? "Your opponent"} hasn't finished yet.`}
      {" "}The result will show up here and on your Ranked page.
    </>
  );
  const playAnotherButton = (
    <button onClick={playAnother} className={btn("ranked", "md")} data-testid="play-another"><Crown size={16} />Play another</button>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-6" data-testid="match" data-status={match.status}>
      {showCube ? (
        <CubeStage
          top={<p data-testid="match-context">{context}</p>}
          scramble={<p className="text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>}
          below={stage === "ready" || stage === "starting" ? (
            <>
              <button
                onClick={start} disabled={stage === "starting" || !hydrated || keyboardBlocked} data-testid="start"
                className={btn("accent", "lg", "min-w-40")}
              >
                {stage === "starting" ? "Revealing…" : "Start"}
              </button>
              <p className="max-w-sm text-xs text-muted" data-testid="start-note">
                Start reveals the scramble and begins 15s of inspection. If you leave or refresh after that, the solve counts as a DNF.
              </p>
            </>
          ) : stage === "solving" ? (
            <p className="text-sm text-muted" data-testid="phase" data-phase={phase}>
              {phase === "inspecting" && "Inspecting. The timer starts on your first turn."}
              {phase === "solving" && "Solving…"}
            </p>
          ) : stage === "submitting" ? (
            <p className="text-sm text-muted" data-testid="submitting">Submitting your solve…</p>
          ) : waiting && (
            // Right under the cube, so Play another is on screen without scrolling.
            <div className="flex flex-col items-center gap-3" data-testid="waiting">
              <p className="max-w-md text-sm text-muted">{waitingText}</p>
              {playAnotherButton}
            </div>
          )}
        >
          <SolveSurface ref={surface} settings={settings} onPhase={setPhase} onFinish={onFinish} />
        </CubeStage>
      ) : (
        <p className="text-sm text-muted" data-testid="match-context">{context}</p>
      )}

      {stage === "submitting" && !showCube && <p data-testid="submitting">Submitting your solve…</p>}

      {abandoned && (
        <div className="flex flex-col items-center gap-3 text-center" data-testid="abandoned">
          <p>You started this match but didn&apos;t finish the solve.</p>
          <p className="text-sm text-muted">
            It counts as a DNF at {new Date(new Date(match.my_started_at!).getTime() + DEADLINE_MS).toLocaleTimeString()}.
          </p>
          <button className="text-sm link" onClick={() => participantId && submit({ participant_id: participantId, dnf: true })}>
            Record the DNF now
          </button>
        </div>
      )}

      {open && finished && ghost && mine && (
        <>
          <GhostResult mine={mine} ghost={ghost} claimedBy={match.status === "both_claimed" ? (match.opponent?.username ?? "Someone") : null} />
          {playAnotherButton}
          {replayScramble && <Replay scramble={replayScramble} players={replayPlayers} settings={settings} />}
        </>
      )}

      {waiting && !showCube && (
        <div className="flex flex-col items-center gap-3 text-center" data-testid="waiting">
          <p className="font-mono text-4xl">{showTime(mine ?? submitted?.solve ?? null)}</p>
          <p className="text-muted">{waitingText}</p>
          {playAnotherButton}
        </div>
      )}

      {match.status === "resolved" && (
        <div className="flex flex-col items-center gap-4 text-center" data-testid="result">
          <p className="text-3xl font-semibold" data-testid="outcome">
            {outcome === "draw" ? "Draw" : outcome === "win" ? "You won" : "You lost"}
          </p>
          {vsGhost && (
            <p className="max-w-md text-sm text-muted" data-testid="vs-ghost">
              Nobody claimed this match within 24 hours, so it was rated against {ghostLabel}.
            </p>
          )}
          <div className="grid grid-cols-2 gap-x-10 gap-y-1 font-mono">
            <span className="text-sm text-muted">you</span>
            <span className="text-sm text-muted">
              <PlayerLink username={vsGhost ? ghost!.profile : match.opponent?.username} testId="opponent-link">{opponentName ?? "opponent"}</PlayerLink>
              {!vsGhost && match.opponent?.supporter && <> <SupporterBadge compact /></>}
            </span>
            <span className="text-2xl" data-testid="my-time">{showTime(mine)}</span>
            <span className="text-2xl" data-testid="their-time">{showTime(opponentSolve)}</span>
          </div>
          {match.delta && (
            <p className="font-mono" data-testid="rating-change">
              {Math.round(match.delta.before)} → {Math.round(match.delta.after)} (<RatingDelta before={match.delta.before} after={match.delta.after} />)
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {playAnotherButton}
            {sharePath && match.delta && hydrated && (
              <span data-testid="share-result">
                <ShareButton url={`${location.origin}${sharePath}`} imageUrl={`${sharePath}/opengraph-image`} title="My VirtualCubeLeague result" label="Share result" />
              </span>
            )}
            {mine?.id && !mine.dnf && <ChallengeButton solveId={mine.id} />}
          </div>
          {replayScramble && <Replay scramble={replayScramble} players={replayPlayers} settings={settings} />}
          <p className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm" data-testid="solve-links">
            {mine?.id && !mine.dnf && <Link className="link" href={`/stats/solve/${mine.id}`}>Your splits &amp; move log</Link>}
            {opponentSolve?.id && !opponentSolve.dnf && (
              <Link className="link" href={`/stats/solve/${opponentSolve.id}`}>{opponentName ?? "Opponent"}&apos;s splits &amp; move log</Link>
            )}
          </p>
        </div>
      )}

      {match.status === "bye" && <p>Nobody claimed this match within 24 hours, so it ended as a bye.</p>}
      {match.status === "cancelled" && <p>This match was cancelled before the scramble was revealed.</p>}
      {message && <p className="text-sm text-danger" data-testid="match-error">{message}</p>}
    </div>
  );
}
