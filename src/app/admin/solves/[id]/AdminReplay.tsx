"use client";

import { useMemo } from "react";
import { Replay } from "@/components/Replay";
import type { LogEntry } from "@/engine";
import { useSettings } from "@/lib/useSettings";

export function AdminReplay({ scramble, moves, dnf }: { scramble: string; moves: LogEntry[]; dnf: boolean }) {
  const { settings } = useSettings();
  const players = useMemo(() => [{ label: "solve", moves, dnf }], [moves, dnf]);
  return <Replay scramble={scramble} players={players} settings={settings} />;
}
