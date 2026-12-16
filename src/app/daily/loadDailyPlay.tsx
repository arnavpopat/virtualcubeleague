// Everything DailyPlay needs for today's event, for the viewer. Shared by /daily/[kind] and
// the landing page (which leads with today's Daily Scramble).
import "server-only";
import type { User } from "@supabase/supabase-js";
import { type DailyEvent, eventForDay, leaderboard, myAttempts, myUnfinished } from "@/lib/daily/data";
import type { DailyKind } from "@/lib/daily/results";
import { averageOf } from "@/lib/solo/stats";
import type { createClient } from "@/lib/supabase/server";
import { DailyBoard } from "./DailyBoard";
import type { DailyPlayData } from "./[kind]/DailyPlay";

type Server = Awaited<ReturnType<typeof createClient>>;

/** Today's event and the props for playing it; null when today's event doesn't exist yet. */
export async function loadDailyPlay(
  supabase: Server, user: User | null, kind: DailyKind,
): Promise<{ event: DailyEvent; data: DailyPlayData } | null> {
  const event = await eventForDay(supabase, kind);
  if (!event) return null;

  const me = user?.id;
  const [board, attempts, unfinished, myRank, streak, recent] = await Promise.all([
    leaderboard(supabase, kind, event.day),
    me ? myAttempts(supabase, event.id, me) : Promise.resolve([]),
    me ? myUnfinished(supabase, event.id, me) : Promise.resolve(null),
    me ? supabase.rpc("daily_my_rank", { p_kind: kind }) : Promise.resolve({ data: null }),
    me ? supabase.rpc("daily_streak", { p_user: me, p_kind: kind }) : Promise.resolve({ data: 0 }),
    // ao12 before today, for the share squares
    me && kind === "comp"
      ? supabase.from("solves").select("dnf, time_ms").eq("user_id", me).lt("created_at", event.starts_at)
          .order("created_at", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
  ]);
  const { data: prof } = me ? await supabase.from("profiles").select("username").eq("id", me).maybeSingle() : { data: null };
  const sharePath = me && attempts.length >= (kind === "comp" ? 5 : 1) ? `/share/daily/${kind}/${event.number}/${prof?.username ?? me}` : null;
  const ao12 = averageOf((recent.data ?? []).reverse().map((s) => (s.dnf ? null : s.time_ms)), 12);
  const r = Array.isArray(myRank.data) ? myRank.data[0] : null;

  return {
    event,
    data: {
      kind,
      event: { id: event.id, number: event.number },
      session: !user ? "none" : user.is_anonymous ? "guest" : "account",
      attempts,
      unfinished,
      rank: r?.rank ?? null,
      total: Number(r?.total ?? board.length),
      ao12: typeof ao12 === "number" ? ao12 : null,
      streak: streak.data ?? 0,
      sharePath,
      board: <DailyBoard kind={kind} number={event.number} rows={board} me={me} />,
    },
  };
}
