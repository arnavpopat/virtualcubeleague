"use client";

// Where the signed-in player stands among all accounts on the /stats summary (stats_percentiles
// in supabase/schema.sql), for all solves or one mode. Null while loading, when they have no
// solves in that mode, or if the request fails: the page then just leaves the percentiles out.
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SolveMode } from "./useMySolves";

export interface Place {
  rank: number;
  of: number;
}
export interface Percentiles {
  solves: Place;
  best: Place | null;
  mean: Place | null;
  total: Place;
}

/** "Top 12%": the share of players at or above you, rounded up so the best is never "Top 0%". */
export function topPercent(p: Place): number {
  return Math.max(1, Math.ceil((100 * p.rank) / p.of));
}

export function usePercentiles(mode: "all" | SolveMode): Percentiles | null {
  const [result, setResult] = useState<{ mode: string; value: Percentiles | null } | null>(null);
  useEffect(() => {
    let alive = true;
    void createClient()
      .rpc("stats_percentiles", mode === "all" ? {} : { p_mode: mode })
      .then(({ data, error }) => {
        if (alive) setResult({ mode, value: error ? null : (data as unknown as Percentiles | null) });
      });
    return () => {
      alive = false;
    };
  }, [mode]);
  return result?.mode === mode ? result.value : null;
}
