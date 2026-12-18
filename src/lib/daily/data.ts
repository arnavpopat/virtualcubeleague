// Server-side reads for the Daily pages, as the signed-in user (RLS applies: other players'
// times and solves only once you've finished, or once the day is over).
import "server-only";
import { dailyDay } from "@/lib/daily/day";
import type { DailyKind } from "@/lib/daily/results";
import type { createClient } from "@/lib/supabase/server";

type Server = Awaited<ReturnType<typeof createClient>>;

export const DAILY_KINDS: readonly DailyKind[] = ["scramble", "comp"];
export const isDailyKind = (k: string): k is DailyKind => (DAILY_KINDS as readonly string[]).includes(k);
export const DAILY_TITLE: Record<DailyKind, string> = { scramble: "Daily Scramble", comp: "Daily Comp" };

export interface DailyEvent {
  id: string;
  day: string;
  kind: DailyKind;
  number: number;
  starts_at: string;
  ends_at: string;
}

export interface BoardRow {
  rank: number;
  user_id: string;
  name: string;
  is_guest: boolean;
  attempts: number;
  ao5_ms: number | null;
  best_ms: number | null;
  dnfs: number;
  complete: boolean;
  /** Per-attempt times (null = DNF); hidden until you've finished or the day is over. */
  times: (number | null)[] | null;
}

export interface MyAttempt {
  attempt_idx: number;
  dnf: boolean;
  time_ms: number | null;
  qtm: number;
  tps: number | null;
}

const EVENT_COLUMNS = "id, day, kind, number, starts_at, ends_at";
/** Today's Daily day (California time), YYYY-MM-DD. */
export const dailyToday = () => dailyDay();

export async function eventForDay(supabase: Server, kind: DailyKind, day = dailyToday()): Promise<DailyEvent | null> {
  const { data } = await supabase.from("daily_events").select(EVENT_COLUMNS).eq("kind", kind).eq("day", day).maybeSingle();
  return data as DailyEvent | null;
}

export async function eventByNumber(supabase: Server, kind: DailyKind, number: number): Promise<DailyEvent | null> {
  const { data } = await supabase.from("daily_events").select(EVENT_COLUMNS).eq("kind", kind).eq("number", number).maybeSingle();
  return data as DailyEvent | null;
}

export async function leaderboard(supabase: Server, kind: DailyKind, day: string, limit = 100): Promise<BoardRow[]> {
  const { data } = await supabase.rpc("daily_leaderboard", { p_kind: kind, p_day: day, p_limit: limit });
  return (data ?? []) as BoardRow[];
}

/** My finished attempts at this event, in order. */
export async function myAttempts(supabase: Server, eventId: string, userId: string): Promise<MyAttempt[]> {
  const { data } = await supabase
    .from("solves").select("attempt_idx, dnf, time_ms, qtm, tps")
    .eq("daily_event_id", eventId).eq("user_id", userId).order("attempt_idx");
  return (data ?? []) as MyAttempt[];
}

/** An attempt I started but haven't submitted (refresh / closed tab), if any. */
export async function myUnfinished(supabase: Server, eventId: string, userId: string) {
  const { data } = await supabase
    .from("participants").select("id, started_at, deadline_at, attempt_idx")
    .eq("daily_event_id", eventId).eq("user_id", userId).is("finished_at", null).maybeSingle();
  return data;
}
