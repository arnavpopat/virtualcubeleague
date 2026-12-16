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
    <div className="mx-auto flex max-w-6xl flex-col gap-24 px-4 py-12 lg:py-20">
      {deleted && (
        <p className={notice()} data-testid="deleted-notice">
          Your account has been deleted.
        </p>
      )}

      <section className="grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,480px)]">
        <div className="flex flex-col gap-6">
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />Ranked 1v1 · Glicko-2
          </span>
          <h1 className="text-[2.75rem] leading-[1.05] sm:text-6xl">Head-to-head speedcubing, on your keyboard.</h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted">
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
              className={`${card} group flex items-center justify-between gap-4 p-5 transition-[border-color,transform,box-shadow] duration-300 ease-fluid hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg active:scale-[0.99]`}
            >
              <span className="flex flex-col gap-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">Today</span>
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
