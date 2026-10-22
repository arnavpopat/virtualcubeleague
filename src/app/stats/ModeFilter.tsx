"use client";

import type { SolveMode } from "@/lib/stats/useMySolves";
import { pill } from "@/components/ui";

export type ModeChoice = "all" | SolveMode;
const MODES: { id: ModeChoice; label: string }[] = [
  { id: "all", label: "All" },
  { id: "solo", label: "Solo" },
  { id: "ranked", label: "Ranked" },
  { id: "live", label: "Live" },
  { id: "daily", label: "Daily" },
  { id: "challenge", label: "Challenge" },
];

export function ModeFilter({ value, onChange, counts }: { value: ModeChoice; onChange: (m: ModeChoice) => void; counts: Record<string, number> }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mode">
      {MODES.filter((m) => m.id === "all" || counts[m.id]).map((m) => (
        <button key={m.id} onClick={() => onChange(m.id)} aria-pressed={value === m.id} className={pill(value === m.id, "px-3 py-1 text-xs")} data-testid={`mode-${m.id}`}>
          {m.label}<span className="ml-1.5 opacity-60">{m.id === "all" ? counts.all : counts[m.id]}</span>
        </button>
      ))}
    </div>
  );
}
