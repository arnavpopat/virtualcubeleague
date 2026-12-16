import Link from "next/link";
import { formatTime } from "@/lib/format";
import { leaderboard } from "@/lib/daily/data";
import { createClient } from "@/lib/supabase/server";
import { Countdown } from "./daily/Countdown";
import { DailyPlay } from "./daily/[kind]/DailyPlay";
import { loadDailyPlay } from "./daily/loadDailyPlay";
import { Crown } from "@/components/icons";
import { btn, notice } from "@/components/ui";

const FEATURES: { title: string; body: string }[] = [
  {
    title: "Ranked, on your schedule",
    body: "You and your opponent get the same scramble. Solve now; they solve when they're on. Ratings use Glicko-2.",
  },
  {
    title: "Live rooms",
    body: "Send a link and race in real time: single solve, best of 3, or average of 5. Friends can join as guests.",
  },
  {
    title: "Fair by construction",
    body: "Random-state scrambles, and every solve is replayed and timed by the server. Times from your browser are never trusted.",
  },
];

/**
 * Cube first: the landing page is today's Daily Scramble, ready to play (one attempt, no
 * account), with Ranked and Solo right under Start. The pitch and boards follow below.
 */
export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [daily, { data: fastest }] = await Promise.all([
    loadDailyPlay(supabase, user, "scramble"),
    supabase.from("leaderboard_fastest").select("user_id, username, best_ms").limit(5),
  ]);
  const played = daily ? (await leaderboard(supabase, "scramble", daily.event.day, 100_000)).length : 0;
  const signedIn = Boolean(user && !user.is_anonymous);

  const actions = (
    <div className="flex flex-wrap items-center justify-center gap-2 pt-2" data-testid="landing-actions">
      <Link href={signedIn ? "/ranked" : "/login?next=/ranked"} className={btn("secondary", "md")} data-testid="cta-primary">
        <Crown size={16} />Play ranked{!signedIn && <> <span className="text-xs font-normal text-muted">(account required)</span></>}
      </Link>
      <Link href="/solo" className={btn("ghost", "md")}>Practice solo</Link>
    </div>
  );

  // Under the cube while playing; at the top once today's attempt is done.
  const dailyHeader = (
    <header className="flex flex-col items-center gap-1 text-center" data-testid="landing-daily">
      <p className="text-sm text-muted">
        One scramble for everyone today, one attempt. No account needed.
        {played > 0 && ` ${played} played so far.`}
      </p>
      <Countdown />
      <Link href="/daily" className="text-sm link">Daily Comp and past days</Link>
    </header>
  );

  return (
    <div className="flex flex-col">
      {deleted && (
        <div className="mx-auto w-full max-w-3xl px-4 pt-6">
          <p className={notice()} data-testid="deleted-notice">Your account has been deleted.</p>
        </div>
      )}

      <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-2 px-4 pt-8 text-center">
        <h1 className="text-3xl leading-tight sm:text-[2.5rem]">Head-to-head speedcubing, on your keyboard.</h1>
        <p className="max-w-xl text-muted">
          Warm up on today&apos;s Daily Scramble, then race someone at your level.
        </p>
      </section>

      <div className="mx-auto w-full max-w-3xl px-4 pt-4">
        {daily ? (
          <DailyPlay header={dailyHeader} title="Daily Scramble" actions={actions} {...daily.data} />
        ) : (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-muted">Today&apos;s Daily Scramble isn&apos;t ready yet. Check back in a minute.</p>
            {actions}
          </div>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-4 pt-20">
        <section className="grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="flex flex-col gap-2 bg-surface p-7">
              <span className="font-mono text-xs text-muted">0{i + 1}</span>
              <h2 className="text-[15px]">{f.title}</h2>
              <p className="text-sm leading-relaxed text-muted">{f.body}</p>
            </div>
          ))}
        </section>

        {fastest && fastest.length > 0 && (
          <section className="flex flex-col gap-3" data-testid="landing-fastest">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg">Fastest ranked singles</h2>
              <Link href="/leaderboard?tab=fastest" className="text-sm link">Full leaderboard</Link>
            </div>
            <ol className="flex flex-col text-sm tabular-nums">
              {fastest.map((r, i) => (
                <li key={r.user_id} className="flex justify-between border-b border-line py-2.5 transition-colors hover:bg-surface-2/60">
                  <span><span className="mr-3 text-muted">{i + 1}</span><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link></span>
                  <span className="font-mono">{r.best_ms != null ? formatTime(r.best_ms) : "–"}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
