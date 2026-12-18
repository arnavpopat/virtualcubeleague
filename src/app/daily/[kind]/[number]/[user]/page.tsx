import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { LogEntry } from "@/engine";
import { DAILY_TITLE, eventByNumber, isDailyKind, leaderboard, dailyToday } from "@/lib/daily/data";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DailyReplays } from "./DailyReplays";

export const metadata: Metadata = { title: "Daily solves · VirtualCubeLeague" };

// One player's attempts at a Daily, with replays. Today, RLS decides what's visible: your own
// always, others' once you've finished all your attempts. Once the day is over they're public
// (logged out too), so the server reads that one event's solves with the service role.
export default async function DailyPlayerPage({ params }: { params: Promise<{ kind: string; number: string; user: string }> }) {
  const { kind, number, user: who } = await params;
  if (!isDailyKind(kind) || !/^\d{1,6}$/.test(number) || !/^[0-9a-f-]{36}$/.test(who)) notFound();
  const supabase = await createClient();
  const event = await eventByNumber(supabase, kind, Number(number));
  if (!event || event.day > dailyToday()) notFound();
  const over = new Date(event.ends_at).getTime() <= Date.now();
  const reader = over ? createAdminClient() : supabase;
  const [rows, { data: solves }] = await Promise.all([
    leaderboard(supabase, kind, event.day, 1000),
    reader.from("solves").select("id, attempt_idx, dnf, time_ms, qtm, tps, scramble, moves")
      .eq("daily_event_id", event.id).eq("user_id", who).order("attempt_idx"),
  ]);
  const row = rows.find((r) => r.user_id === who);
  const { data: { user } } = await supabase.auth.getUser();
  if (!row) notFound();
  const back = event.day === dailyToday() ? `/daily/${kind}` : `/daily/${kind}/${event.number}`;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted"><Link className="hover:underline" href={back}>{DAILY_TITLE[kind]} #{event.number}</Link></p>
        <h1 className="text-2xl font-semibold"><span className={row.is_guest ? "" : "font-mono"}>{row.name}</span> · {row.rank}{row.rank === 1 ? " 🏆" : ""}</h1>
      </header>
      {solves && solves.length > 0 ? (
        <DailyReplays
          solves={solves.map((s) => ({ ...s, attempt_idx: s.attempt_idx ?? 0, moves: (s.moves ?? []) as unknown as LogEntry[] }))}
          name={row.name}
          challengeable={over && user?.id === who}
        />
      ) : (
        <p className="text-muted" data-testid="replays-locked">
          {kind === "comp" ? "Finish all five of today's attempts" : "Play today's scramble"} to see other players&apos; solves.
          They&apos;re open to everyone once the day is over.
        </p>
      )}
    </div>
  );
}
