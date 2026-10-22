import Link from "next/link";
import { formatTime } from "@/lib/format";
import { eventForDay, leaderboard } from "@/lib/daily/data";
import { createClient } from "@/lib/supabase/server";
import { DemoCubeLazy } from "./_landing/DemoCubeLazy";
import { Crown } from "@/components/icons";
import { btn, card, notice } from "@/components/ui";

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

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const supabase = await createClient();
  const [{ data: { user } }, { data: fastest }, daily] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("leaderboard_fastest").select("user_id, username, best_ms").limit(5),
    eventForDay(supabase, "scramble"),
  ]);
  const played = daily ? (await leaderboard(supabase, "scramble", daily.day, 100_000)).length : 0;
  const signedIn = Boolean(user && !user.is_anonymous);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-20 px-4 py-12 lg:py-16">
      {deleted && (
        <p className={notice()} data-testid="deleted-notice">
          Your account has been deleted.
        </p>
      )}

      <section className="grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,480px)]">
        <div className="flex flex-col gap-6">
          <h1 className="text-4xl leading-tight sm:text-5xl">Head-to-head speedcubing, on your keyboard.</h1>
          <p className="max-w-xl text-lg text-muted">
            Solve a virtual 3x3 with cstimer-style keys. Get matched by rating on the same scramble, race friends live,
            and climb the leaderboard.
          </p>
          <div className="flex flex-wrap gap-3">
            {signedIn ? (
              <>
                <Link href="/ranked" className={btn("ranked", "lg")} data-testid="cta-primary"><Crown />Play ranked</Link>
                <Link href="/solo" className={btn("secondary", "lg")}>Practice solo</Link>
              </>
            ) : (
              <>
                <Link href="/login?next=/ranked" className={btn("ranked", "lg")} data-testid="cta-primary">
                  <Crown />Play ranked <span className="text-sm font-normal opacity-75">(account required)</span>
                </Link>
                <Link href="/solo" className={btn("secondary", "lg")}>Practice solo</Link>
              </>
            )}
          </div>
          {daily && (
            <Link
              href="/daily/scramble" data-testid="landing-daily"
              className={`${card} group flex items-center justify-between gap-4 p-5 transition-[border-color,transform] duration-150 hover:border-accent/60 active:scale-[0.99]`}
            >
              <span className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-accent">Today</span>
                <span className="text-lg font-semibold">Daily Scramble #{daily.number}</span>
                <span className="text-sm text-muted">
                  One scramble for everyone, one attempt. No account needed.{played > 0 && ` ${played} played so far.`}
                </span>
              </span>
              <span className={btn("accent", "md", "shrink-0")}>Play</span>
            </Link>
          )}
          <p className="text-sm text-muted">Free. Desktop keyboard required to play.</p>
        </div>
        <DemoCubeLazy />
      </section>

      <section className="grid gap-6 md:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className={`${card} flex flex-col gap-2 p-6`}>
            <h2 className="">{f.title}</h2>
            <p className="text-sm text-muted">{f.body}</p>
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
              <li key={r.user_id} className="flex justify-between border-b border-line py-2">
                <span><span className="mr-3 text-muted">{i + 1}</span><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link></span>
                <span className="font-mono">{r.best_ms != null ? formatTime(r.best_ms) : "–"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
