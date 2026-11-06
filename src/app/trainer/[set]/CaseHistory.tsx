"use client";

// Premium part of a trainer case (new_docs/SPEC_2.md § 3.5): your history on the case (every
// attempt, ao5, ao12) and, for OLL / PLL, how often it came up in your real solves and its
// average there. Rendered only when the server says the player has Premium; solve_analysis rows
// come only through RLS (has_premium) too.
import { useEffect, useState } from "react";
import { TrendChart } from "@/components/TrendChart";
import { formatTime } from "@/lib/format";
import { type Time, rollingAverage } from "@/lib/stats/averages";
import { createClient } from "@/lib/supabase/client";
import type { CaseSetId } from "@/lib/trainer/sets";

const LIMIT = 1000;

export function CaseHistory({ set, id, userId }: { set: CaseSetId; id: string; userId: string }) {
  const [times, setTimes] = useState<Time[] | null>(null);
  const [seen, setSeen] = useState<{ count: number; avg: number | null } | null>(null);

  useEffect(() => {
    let alive = true;
    const supabase = createClient();
    void supabase.from("trainer_attempts").select("time_ms, success").eq("case_set", set).eq("case_id", id)
      .order("created_at", { ascending: false }).limit(LIMIT)
      .then(({ data }) => alive && setTimes((data ?? []).reverse().map((a) => (a.success ? a.time_ms : null))));
    if (set !== "f2l") {
      // The most recent LIMIT for the average; the count is exact.
      const col = set === "oll" ? "oll" : "pll";
      void supabase.from("solve_analysis").select(`${col}_ms`, { count: "exact" }).eq("user_id", userId).eq(`${col}_case`, id)
        .order("created_at", { ascending: false }).limit(LIMIT)
        .then(({ data, count }) => {
          const ms = (data ?? []).map((r) => (r as Record<string, number | null>)[`${col}_ms`]).filter((v): v is number => v !== null);
          if (alive) setSeen({ count: count ?? ms.length, avg: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null });
        });
    }
    return () => {
      alive = false;
    };
  }, [set, id, userId]);

  return (
    <div className="flex max-w-2xl flex-col gap-3" data-testid="case-history">
      {seen && (
        <p className="text-sm" data-testid="case-seen">
          {seen.count
            ? <>Seen in {seen.count} of your real solves{seen.avg !== null && <>, avg <span className="font-mono">{formatTime(Math.round(seen.avg))}</span></>}.</>
            : <span className="text-muted">Not seen in your analyzed solves yet.</span>}
        </p>
      )}
      {times === null ? (
        <p className="text-sm text-muted">Loading your history…</p>
      ) : times.filter((t) => t !== null).length < 2 ? (
        <p className="text-sm text-muted">Your history on this case shows up after a couple of attempts.</p>
      ) : (
        <TrendChart
          title="Your attempts on this case" unit="attempt"
          series={[
            { label: "time", values: times },
            // An average joins the chart (and the legend) once there are enough attempts for it.
            ...[5, 12].filter((k) => times.length >= k).map((k) => ({ label: `ao${k}`, values: rollingAverage(times, k) })),
          ]}
        />
      )}
    </div>
  );
}
