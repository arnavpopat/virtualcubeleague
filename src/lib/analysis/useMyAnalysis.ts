"use client";

// The signed-in player's solve analyses, by solve id, for the Stats stage panel. RLS returns rows
// only with Premium (and also resolved opponents', hence the user_id filter); the API caps a
// request at 1000 rows, so it pages.
import { useEffect, useState } from "react";
import type { StageSplit } from "@/engine/analysis";
import { createClient } from "@/lib/supabase/client";
import type { AnalysisLite } from "./aggregate";

export interface MyAnalysis extends AnalysisLite {
  method: string;
}

const PAGE = 1000;
const MAX = 50_000;

export function useMyAnalysis(userId: string): { analysis: Map<string, MyAnalysis> | null; error: string | null } {
  const [analysis, setAnalysis] = useState<Map<string, MyAnalysis> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const supabase = createClient();
      const all = new Map<string, MyAnalysis>();
      for (let from = 0; from < MAX; from += PAGE) {
        const { data, error: e } = await supabase
          .from("solve_analysis").select("solve_id, method, stages, cross_ms, f2l_ms, oll_ms, pll_ms, oll_case, pll_case")
          .eq("user_id", userId).order("solve_id").range(from, from + PAGE - 1);
        if (e) {
          if (alive) setError("Couldn't load your solve analysis.");
          return;
        }
        for (const { solve_id, stages, ...r } of data ?? []) all.set(solve_id, { ...r, stages: stages as unknown as StageSplit[] });
        if ((data?.length ?? 0) < PAGE) break;
      }
      if (alive) setAnalysis(all);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);
  return { analysis, error };
}
