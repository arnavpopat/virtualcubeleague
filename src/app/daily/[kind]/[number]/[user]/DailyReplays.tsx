"use client";

// Replays of one player's Daily attempts, one at a time.
import { useState } from "react";
import { Replay } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import { showAttempt } from "@/lib/daily/results";
import { useSettings } from "@/lib/useSettings";
import { pill } from "@/components/ui";

interface Solve {
  attempt_idx: number;
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  scramble: string;
  moves: LogEntry[];
}

export function DailyReplays({ solves, name }: { solves: Solve[]; name: string }) {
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
    </div>
  );
}
