"use client";

// Replays of one player's Daily attempts, one at a time.
import { useState } from "react";
import { ChallengeButton } from "@/components/ChallengeButton";
import { Replay } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import { showAttempt } from "@/lib/daily/results";
import { useSettings } from "@/lib/useSettings";
import { pill } from "@/components/ui";

interface Solve {
  id: string;
  attempt_idx: number;
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  scramble: string;
  moves: LogEntry[];
}

/** `challengeable`: my own solves on a day that's over, so each can become a challenge link. */
export function DailyReplays({ solves, name, challengeable = false }: { solves: Solve[]; name: string; challengeable?: boolean }) {
  const { settings } = useSettings();
  const [i, setI] = useState(0);
  const s = solves[i];
  return (
    <div className="flex flex-col items-center gap-4" data-testid="daily-replays">
      {solves.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Attempt">
          {solves.map((x, k) => (
            <button key={x.attempt_idx} onClick={() => setI(k)} aria-pressed={k === i} className={pill(k === i, "px-3 py-1 font-mono text-xs")}>
              #{x.attempt_idx + 1} {showAttempt(x.dnf ? null : x.time_ms)}
            </button>
          ))}
        </div>
      )}
      <p className="font-mono text-sm text-muted">{s.scramble}</p>
      <Replay key={s.attempt_idx} scramble={s.scramble} players={[{ label: name, moves: s.moves, dnf: s.dnf }]} settings={settings} />
      {challengeable && !s.dnf && <ChallengeButton key={s.id} solveId={s.id} label="Challenge a friend with this scramble" />}
    </div>
  );
}
