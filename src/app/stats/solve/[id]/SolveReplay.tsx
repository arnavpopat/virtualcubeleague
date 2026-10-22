"use client";

import { Replay } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import { useSettings } from "@/lib/useSettings";

export function SolveReplay({ scramble, moves, dnf }: { scramble: string; moves: LogEntry[]; dnf: boolean }) {
  const { settings } = useSettings();
  if (!moves.length) return null;
  return <Replay scramble={scramble} players={[{ label: "replay", moves, dnf }]} settings={settings} />;
}
