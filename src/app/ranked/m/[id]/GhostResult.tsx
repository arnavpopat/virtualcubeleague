// The instant, unrated result against a ghost, shown once you've submitted
// (new_docs/SPEC_2.md § 12). The rated result comes later.
import { PlayerLink } from "@/components/PlayerLink";
import { formatTime } from "@/lib/format";
import { versusGhost } from "@/lib/ranked/ghost";
import type { GhostView, SolveView } from "./MatchClient";

interface Props {
  mine: SolveView;
  ghost: GhostView;
  /** A real player has claimed the match and is playing it. */
  claimedBy: string | null;
}

export function GhostResult({ mine, ghost, claimedBy }: Props) {
  const { result, marginMs } = versusGhost(mine, ghost.solve.time_ms ?? 0);
  const verdict = mine.dnf
    ? "you DNF'd."
    : result === "draw"
      ? "a tie."
      : `you ${result === "win" ? "won" : "lost"} by ${formatTime(marginMs!)}s.`;
  return (
    <section className="flex flex-col items-center gap-3 text-center" data-testid="ghost-result" data-result={result}>
      <p className="text-xl">
        Against <PlayerLink username={ghost.profile} testId="ghost-link">{ghost.username}</PlayerLink>&apos;s ghost ({Math.round(ghost.rating)}):{" "}
        <strong className={result === "win" ? "text-success" : result === "loss" ? "text-danger" : ""}>{verdict}</strong>
      </p>
      <div className="grid grid-cols-2 gap-x-10 gap-y-1 font-mono">
        <span className="text-sm text-muted">you</span>
        <span className="text-sm text-muted"><PlayerLink username={ghost.profile}>{ghost.username}</PlayerLink>&apos;s ghost</span>
        <span className="text-2xl" data-testid="my-time">{mine.dnf || mine.time_ms === null ? "DNF" : formatTime(mine.time_ms)}</span>
        <span className="text-2xl" data-testid="ghost-time">{formatTime(ghost.solve.time_ms ?? 0)}</span>
      </div>
      <p className="max-w-md text-sm text-muted" data-testid="ghost-note">
        {claimedBy
          ? `${claimedBy} is playing this scramble now. Your rated result arrives when they finish; this one is unrated.`
          : "No one has claimed your match yet. Your rated result arrives when someone does, or in 24h against the ghost."}
      </p>
    </section>
  );
}
