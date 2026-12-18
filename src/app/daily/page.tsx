import type { Metadata } from "next";
import Link from "next/link";
import { DAILY_KINDS, DAILY_TITLE, eventForDay, leaderboard, myAttempts } from "@/lib/daily/data";
import type { DailyKind } from "@/lib/daily/results";
import { createClient } from "@/lib/supabase/server";
import { btn, card } from "@/components/ui";
import { Countdown } from "./Countdown";
import { DailyBoard } from "./DailyBoard";

export const metadata: Metadata = { title: "Daily · VirtualCubeLeague" };

const BLURB: Record<DailyKind, string> = {
  scramble: "One scramble for everyone today. One attempt. No account needed.",
  comp: "Five scrambles, a WCA average of 5. Play them any time today. Account required.",
};

export default async function DailyPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const cards = await Promise.all(DAILY_KINDS.map(async (kind) => {
    const event = await eventForDay(supabase, kind);
    if (!event) return { kind, event, board: [], mine: 0 };
    const [board, mine] = await Promise.all([
      leaderboard(supabase, kind, event.day),
      user ? myAttempts(supabase, event.id, user.id).then((a) => a.length) : Promise.resolve(0),
    ]);
    return { kind, event, board, mine };
  }));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold">Daily</h1>
        <p className="text-muted">Everyone in the world gets the same scrambles each day. A new Daily starts at midnight California time.</p>
        <Countdown />
        <p className="text-sm text-muted">
          Coming soon: the <Link className="link" href="/weekly">Weekly Comp and Live Final</Link>.
        </p>
      </header>
      {/* The cards share the grid's rows (subgrid), so titles, blurbs, buttons and boards line up
          side by side whatever each blurb wraps to. */}
      <div className="grid gap-x-6 gap-y-10 md:grid-cols-2">
        {cards.map(({ kind, event, board, mine }) => {
          const needed = kind === "comp" ? 5 : 1;
          return (
            <section key={kind} className={`${card} row-span-5 grid grid-rows-subgrid gap-4 p-6`} data-testid={`daily-card-${kind}`}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold">{DAILY_TITLE[kind]}{event && ` #${event.number}`}</h2>
                <span className="text-sm text-muted">{board.length} played</span>
              </div>
              <p className="text-sm text-muted">{BLURB[kind]}</p>
              {event ? (
                <Link href={`/daily/${kind}`} className={btn(mine >= needed ? "secondary" : kind === "scramble" ? "accent" : "primary", "md", "self-start justify-self-start")}>
                  {mine >= needed ? "See your result" : mine > 0 ? `Continue (${mine}/5)` : `Play the ${DAILY_TITLE[kind]}`}
                </Link>
              ) : (
                <p className="text-sm text-muted">Not ready yet. Check back in a minute.</p>
              )}
              <div>{event && <DailyBoard kind={kind} number={event.number} rows={board} me={user?.id} limit={5} />}</div>
              {event && event.number > 1 ? (
                <p className="self-end text-xs text-muted">
                  Past days:{" "}
                  {Array.from({ length: Math.min(5, event.number - 1) }, (_, i) => event.number - 1 - i).map((n) => (
                    <Link key={n} className="mr-2 hover:underline" href={`/daily/${kind}/${n}`}>#{n}</Link>
                  ))}
                </p>
              ) : <span />}
            </section>
          );
        })}
      </div>
    </div>
  );
}
