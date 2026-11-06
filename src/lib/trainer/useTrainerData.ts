"use client";

// A player's trainer data for one set: learning status and own algorithm per case (prefs), and
// per-case numbers from their attempts (attempts, best, average of the last 12, recent times and
// outcomes for the sparkline and smart mode). Signed out: everything empty, and nothing is saved.
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SetId } from "./sets";

export type Status = "not_started" | "learning" | "learned";
export interface CaseStats {
  attempts: number;
  best: number | null;
  /** Mean of the last 12 successful attempts (fewer if that's all there is). */
  ao12: number | null;
  /** The last 20 successful times, newest first. */
  recent: number[];
  /** The last 12 attempts' outcomes (true = solved), newest first. */
  outcomes: boolean[];
  status: Status;
  alg: string | null;
}
export const EMPTY: CaseStats = { attempts: 0, best: null, ao12: null, recent: [], outcomes: [], status: "not_started", alg: null };

const RECENT = 20;
const OUTCOMES = 12;
const mean12 = (r: number[]) => (r.length ? r.slice(0, 12).reduce((x, y) => x + y, 0) / Math.min(12, r.length) : null);

/** Share of the last 12 attempts that failed. */
export const failRate = (s: CaseStats) => (s.outcomes.length ? s.outcomes.filter((ok) => !ok).length / s.outcomes.length : 0);

/** `s` with one more attempt, newest. */
export function withAttempt(s: CaseStats, timeMs: number, success: boolean): CaseStats {
  const recent = success ? [timeMs, ...s.recent].slice(0, RECENT) : s.recent;
  return {
    ...s,
    attempts: s.attempts + 1,
    best: success ? (s.best === null ? timeMs : Math.min(s.best, timeMs)) : s.best,
    recent,
    ao12: mean12(recent),
    outcomes: [success, ...s.outcomes].slice(0, OUTCOMES),
  };
}

export function useTrainerData(set: SetId, userId: string | null) {
  const [stats, setStats] = useState<Map<string, CaseStats>>(new Map());
  const [loaded, setLoaded] = useState(!userId);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    (async () => {
      const supabase = createClient();
      const [{ data: prefs }, { data: attempts }] = await Promise.all([
        supabase.from("trainer_case_prefs").select("case_id, status, alg").eq("case_set", set),
        supabase.from("trainer_attempts").select("case_id, time_ms, success").eq("case_set", set)
          .order("created_at", { ascending: false }).limit(5000),
      ]);
      const m = new Map<string, CaseStats>();
      const get = (id: string) => m.get(id) ?? (m.set(id, { ...EMPTY, recent: [], outcomes: [] }), m.get(id)!);
      for (const a of attempts ?? []) { // newest first
        const s = get(a.case_id);
        s.attempts++;
        if (s.outcomes.length < OUTCOMES) s.outcomes.push(a.success);
        if (!a.success) continue;
        s.best = s.best === null ? a.time_ms : Math.min(s.best, a.time_ms);
        if (s.recent.length < RECENT) s.recent.push(a.time_ms);
      }
      for (const s of m.values()) s.ao12 = mean12(s.recent);
      for (const p of prefs ?? []) Object.assign(get(p.case_id), { status: p.status as Status, alg: p.alg });
      if (alive) {
        setStats(m);
        setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [set, userId]);

  const patch = (id: string, change: Partial<CaseStats>) =>
    setStats((prev) => new Map(prev).set(id, { ...(prev.get(id) ?? EMPTY), ...change }));

  /** Learning status: clients may insert a row or update its status (not upsert: the key isn't updatable). */
  const setStatus = useCallback(async (caseId: string, status: Status) => {
    if (!userId) return;
    patch(caseId, { status });
    const supabase = createClient();
    const { data } = await supabase.from("trainer_case_prefs").update({ status, updated_at: new Date().toISOString() })
      .eq("case_set", set).eq("case_id", caseId).select("case_id");
    if (!data?.length) await supabase.from("trainer_case_prefs").insert({ user_id: userId, case_set: set, case_id: caseId, status });
  }, [set, userId]);

  /** Own algorithm, checked by the server; returns an error message, or null when saved. */
  const setAlg = useCallback(async (caseId: string, alg: string): Promise<string | null> => {
    const res = await fetch("/api/trainer/alg", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ set, case_id: caseId, alg }),
    });
    const body = (await res.json().catch(() => ({}))) as { alg?: string | null; error?: string };
    if (!res.ok) return body.error ?? "Couldn't save.";
    patch(caseId, { alg: body.alg ?? null });
    return null;
  }, [set]);

  /** Count an attempt from this session right away (the drill also saves it with recordAttempt). */
  const addAttempt = useCallback((caseId: string, timeMs: number, success: boolean) =>
    setStats((prev) => new Map(prev).set(caseId, withAttempt(prev.get(caseId) ?? EMPTY, timeMs, success))), []);

  return { stats, loaded, setStatus, setAlg, addAttempt };
}

/** Record one drill attempt (signed in only). */
export async function recordAttempt(userId: string | null, row: { case_set: SetId; case_id: string; time_ms: number; moves: number; success: boolean; optimal?: number }) {
  if (!userId) return;
  await createClient().from("trainer_attempts").insert({ user_id: userId, ...row, time_ms: Math.min(600_000, Math.round(row.time_ms)) });
}
