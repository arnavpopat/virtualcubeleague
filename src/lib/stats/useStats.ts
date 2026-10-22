"use client";

// computeStats in a Web Worker; falls back to the main thread if workers aren't available.
// Returns null until the result for exactly these `times` is in: a result for the previous
// input (e.g. before a filter change) would index into the wrong solves.
import { useEffect, useRef, useState } from "react";
import { type StatsResult, type Time, computeStats } from "./averages";

export function useStats(times: Time[] | null): StatsResult | null {
  const [done, setDone] = useState<{ times: Time[]; result: StatsResult } | null>(null);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    try {
      worker.current = new Worker(new URL("./stats.worker.ts", import.meta.url));
    } catch {
      worker.current = null;
    }
    return () => worker.current?.terminate();
  }, []);

  useEffect(() => {
    if (!times) return;
    const id = ++seq.current;
    const w = worker.current;
    if (!w) {
      setDone({ times, result: computeStats(times) });
      return;
    }
    const onMessage = (e: MessageEvent<{ id: number; result: StatsResult }>) => {
      if (e.data.id === seq.current) setDone({ times, result: e.data.result });
    };
    w.addEventListener("message", onMessage);
    w.postMessage({ id, times });
    return () => w.removeEventListener("message", onMessage);
  }, [times]);

  return done && done.times === times ? done.result : null;
}
