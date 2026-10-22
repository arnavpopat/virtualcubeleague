// Server-side Daily reads for /api/solve/submit (service role).
import "server-only";
import { type Attempt, isOutlier, wcaAo5 } from "@/lib/daily/results";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export async function dailyScramble(admin: Admin, eventId: string, attemptIdx: number): Promise<string | null> {
  const { data } = await admin.from("daily_events").select("scrambles").eq("id", eventId).single();
  return data?.scrambles[attemptIdx] ?? null;
}

/**
 * DAILY_OUTLIER, decided at the 5th Daily Comp attempt: the average beats the player's best
 * previous Daily Comp average by more than 15%. No previous complete average: no flag.
 */
export async function dailyOutlier(admin: Admin, userId: string, eventId: string, attemptIdx: number, timeMs: Attempt): Promise<boolean> {
  if (attemptIdx !== 4) return false;
  const { data: e } = await admin.from("daily_events").select("kind").eq("id", eventId).single();
  if (e?.kind !== "comp") return false;
  const { data: rows } = await admin
    .from("solves").select("daily_event_id, attempt_idx, dnf, time_ms").eq("user_id", userId).eq("mode", "daily")
    .not("daily_event_id", "is", null);
  const byEvent = new Map<string, Attempt[]>();
  for (const r of rows ?? []) {
    const list = byEvent.get(r.daily_event_id!) ?? [];
    list[r.attempt_idx!] = r.dnf ? null : r.time_ms;
    byEvent.set(r.daily_event_id!, list);
  }
  const today = [...(byEvent.get(eventId) ?? [])];
  today[4] = timeMs;
  byEvent.delete(eventId);
  const previous = [...byEvent.values()]
    .map((t) => wcaAo5(Array.from({ length: 5 }, (_, i) => (i in t ? t[i] : null))))
    .filter((a): a is number => typeof a === "number" && a > 0);
  return isOutlier(wcaAo5(today), previous.length ? Math.min(...previous) : null);
}

/** What the player learns after submitting a daily attempt: their place so far. */
export async function dailySummary(admin: Admin, eventId: string, userId: string) {
  const { data: e } = await admin.from("daily_events").select("kind, number, day").eq("id", eventId).single();
  if (!e) return undefined;
  const { data: board } = await admin.rpc("daily_leaderboard", { p_kind: e.kind, p_day: e.day, p_limit: 1_000_000 });
  const me = board?.find((r) => r.user_id === userId);
  return { kind: e.kind, number: e.number, rank: me?.rank ?? null, total: board?.length ?? 0, attempts: me?.attempts ?? 0 };
}
