import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  DAILY_TITLE, eventForDay, isDailyKind, leaderboard, myAttempts, myUnfinished,
} from "@/lib/daily/data";
import { averageOf } from "@/lib/solo/stats";
import { createClient } from "@/lib/supabase/server";
import { Countdown } from "../Countdown";
import { DailyBoard } from "../DailyBoard";
import { DailyPlay } from "./DailyPlay";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  const { kind } = await params;
  return { title: `${isDailyKind(kind) ? DAILY_TITLE[kind] : "Daily"} · VirtualCubeLeague` };
}

export default async function DailyKindPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isDailyKind(kind)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const event = await eventForDay(supabase, kind);

  const header = (
    <header className="flex flex-col items-center gap-1 text-center">
      <p className="text-sm text-muted"><Link className="hover:underline" href="/daily">Daily</Link></p>
      <h1 className="text-3xl font-semibold">{DAILY_TITLE[kind]}{event && ` #${event.number}`}</h1>
      <p className="text-sm text-muted">
        {kind === "comp" ? "Five scrambles, a WCA average, one try each. Account required." : "One scramble for everyone today, one attempt. No account needed."}
      </p>
      <Countdown />
    </header>
  );
  if (!event) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
        {header}
        <p className="text-center text-muted">Today&apos;s {DAILY_TITLE[kind]} isn&apos;t ready yet. Check back in a minute.</p>
      </div>
    );
  }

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

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
      <DailyPlay
        header={header}
        title={DAILY_TITLE[kind]}
        kind={kind}
        event={{ id: event.id, number: event.number }}
        session={!user ? "none" : user.is_anonymous ? "guest" : "account"}
        attempts={attempts}
        unfinished={unfinished}
        rank={r?.rank ?? null}
        total={Number(r?.total ?? board.length)}
        ao12={typeof ao12 === "number" ? ao12 : null}
        streak={streak.data ?? 0}
        sharePath={sharePath}
        board={<DailyBoard kind={kind} number={event.number} rows={board} me={me} />}
      />
    </div>
  );
}
