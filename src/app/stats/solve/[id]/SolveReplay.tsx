"use client";

import { useRef } from "react";
import { MoveLog } from "@/components/MoveLog";
import { Replay, type ReplayHandle } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import type { StageSplit } from "@/engine/analysis";
import { useSettings } from "@/lib/useSettings";

export interface MoveLogData {
  /** CFOP stages, or null when the solve isn't CFOP (or isn't analyzed yet). */
  stages: StageSplit[] | null;
  cases: { oll: string | null; pll: string | null };
  timeMs: number;
  qtm: number;
}

/** The replay, and under it the Move log when the page passes `log` (premium, decided on the server). */
export function SolveReplay({ scramble, moves, dnf, log }: { scramble: string; moves: LogEntry[]; dnf: boolean; log?: MoveLogData | null }) {
  const { settings } = useSettings();
  const replay = useRef<ReplayHandle>(null);
  if (!moves.length) return null;
  return (
    <>
      <Replay ref={replay} scramble={scramble} players={[{ label: "replay", moves, dnf }]} settings={settings} />
      {log && <MoveLog scramble={scramble} moves={moves} {...log} onSeek={(t) => replay.current?.seek(t)} />}
    </>
  );
}
