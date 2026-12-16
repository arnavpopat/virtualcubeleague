import Link from "next/link";
import { formatTime } from "@/lib/format";
import { eventForDay, leaderboard } from "@/lib/daily/data";
import { createClient } from "@/lib/supabase/server";
import { DemoCubeLazy } from "./_landing/DemoCubeLazy";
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
    <div className="mx-auto flex max-w-6xl flex-col gap-24 px-4 py-12 lg:py-20">
      {deleted && (
        <p className={notice()} data-testid="deleted-notice">
          Your account has been deleted.
        </p>
      )}

      <section className="grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,480px)]">
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <h1 className="text-[2.75rem] leading-[1.05] sm:text-6xl">Head-to-head speedcubing, on your keyboard.</h1>
            <p className="text-lg text-muted">Matched by rating, same scramble. Or race a friend live.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href={signedIn ? "/ranked" : "/login?next=/ranked"} className={btn("ranked", "lg")} data-testid="cta-primary">
              <Crown />Play ranked
            </Link>
            <Link href="/solo" className={btn("secondary", "lg")}>Practice solo</Link>
          </div>
          {daily && (
            <Link href="/daily/scramble" data-testid="landing-daily" className="group w-fit text-sm text-muted transition-colors hover:text-fg">
              Today&apos;s Daily Scramble #{daily.number}{played > 0 && ` · ${played} played`}
              <span className="ml-1 inline-block transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">→</span>
            </Link>
          )}
        </div>
        <DemoCubeLazy />
      </section>

      <section className="grid overflow-hidden rounded-xl border border-line bg-line gap-px md:grid-cols-3">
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
  );
}
