"use client";

// Perf overlay, toggled with ` (docs/CUBE_ENGINE.md § 9). Polls the session's
// stats a few times a second; never touches the keypress path.
import { useEffect, useState, type RefObject } from "react";
import type { PerfSnapshot } from "@/lib/solve/perf";
import type { SolveSession } from "@/lib/solve/session";

export function DevOverlay({ sessionRef }: { sessionRef: RefObject<SolveSession | null> }) {
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState<PerfSnapshot | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Backquote" && !e.repeat) setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setStats(sessionRef.current?.perf.snapshot() ?? null), 250);
    return () => clearInterval(id);
  }, [open, sessionRef]);

  if (!open || !stats) return null;
  return (
    <div className="absolute left-2 top-2 rounded bg-black/75 px-3 py-2 font-mono text-xs text-white">
      <div>fps {stats.fps.toFixed(0)}</div>
      <div>max frame {stats.maxFrameMs.toFixed(1)} ms</div>
      <div>p95 input→draw {stats.p95LatencyMs.toFixed(1)} ms ({stats.samples})</div>
    </div>
  );
}
