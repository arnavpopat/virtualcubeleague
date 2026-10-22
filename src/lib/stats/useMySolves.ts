"use client";

// All of the signed-in player's solves, oldest first, for the Stats pages. RLS returns only
// their own rows here (user_id filter); the API caps a request at 1000 rows, so it pages.
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type SolveMode = "solo" | "ranked" | "live" | "daily" | "challenge";
export interface MySolve {
  id: string;
  mode: SolveMode;
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  tps: number | null;
  scramble: string;
  created_at: string;
}

const PAGE = 1000;
const MAX = 50_000;

export function useMySolves(userId: string): { solves: MySolve[] | null; error: string | null } {
  const [solves, setSolves] = useState<MySolve[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const supabase = createClient();
      const all: MySolve[] = [];
      for (let from = 0; from < MAX; from += PAGE) {
        const { data, error: e } = await supabase
          .from("solves").select("id, mode, dnf, time_ms, qtm, tps, scramble, created_at")
          .eq("user_id", userId).order("created_at").order("id").range(from, from + PAGE - 1);
        if (e) {
          if (alive) setError("Couldn't load your solves.");
          return;
        }
        all.push(...(data as MySolve[]));
        if ((data?.length ?? 0) < PAGE) break;
      }
      if (alive) setSolves(all);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);
  return { solves, error };
}
