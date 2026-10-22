import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DAILY_TITLE, eventByNumber, isDailyKind, leaderboard, utcToday } from "@/lib/daily/data";
import { createClient } from "@/lib/supabase/server";
import { DailyBoard } from "../../DailyBoard";

export const metadata: Metadata = { title: "Daily results · VirtualCubeLeague" };

// A past day's results. Today's goes to the play page; tomorrow's doesn't exist yet as far as
// anyone outside the server is concerned.
export default async function DailyArchivePage({ params }: { params: Promise<{ kind: string; number: string }> }) {
  const { kind, number } = await params;
  if (!isDailyKind(kind) || !/^\d{1,6}$/.test(number)) notFound();
  const supabase = await createClient();
  const event = await eventByNumber(supabase, kind, Number(number));
  if (!event || event.day > utcToday()) notFound();
  if (event.day === utcToday()) redirect(`/daily/${kind}`);
  const { data: { user } } = await supabase.auth.getUser();
  const rows = await leaderboard(supabase, kind, event.day, 1000);
  const n = event.number;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted"><Link className="hover:underline" href="/daily">Daily</Link></p>
        <h1 className="text-3xl font-semibold">{DAILY_TITLE[kind]} #{n}</h1>
        <p className="text-sm text-muted">
          {new Date(`${event.day}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "long", timeZone: "UTC" })} (UTC) · {rows.length} played
        </p>
      </header>
      <DailyBoard kind={kind} number={n} rows={rows} me={user?.id} />
      <nav className="flex justify-between text-sm">
        {n > 1 ? <Link className="link" href={`/daily/${kind}/${n - 1}`}>← #{n - 1}</Link> : <span />}
        <Link className="link" href={`/daily/${kind}/${n + 1}`}>#{n + 1} →</Link>
      </nav>
    </div>
  );
}
