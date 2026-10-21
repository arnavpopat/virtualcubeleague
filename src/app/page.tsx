import Link from "next/link";
import { formatTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { DemoCubeLazy } from "./_landing/DemoCubeLazy";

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
  const [{ data: { user } }, { data: fastest }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("leaderboard_fastest").select("user_id, username, best_ms").limit(5),
  ]);
  const signedIn = Boolean(user && !user.is_anonymous);
  const primary = "rounded-lg bg-neutral-900 px-6 py-3 font-semibold text-white dark:bg-white dark:text-black";
  const secondary = "rounded-lg border border-neutral-500/40 px-6 py-3 font-semibold";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-20 px-4 py-12 lg:py-16">
      {deleted && (
        <p className="rounded border border-neutral-500/40 px-3 py-2 text-sm" data-testid="deleted-notice">
          Your account has been deleted.
        </p>
      )}

      <section className="grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,480px)]">
        <div className="flex flex-col gap-6">
          <h1 className="text-4xl font-semibold leading-tight sm:text-5xl">Head-to-head speedcubing, on your keyboard.</h1>
          <p className="max-w-xl text-lg text-neutral-500">
            Solve a virtual 3x3 with cstimer-style keys. Get matched by rating on the same scramble, race friends live,
            and climb the leaderboard.
          </p>
          <div className="flex flex-wrap gap-3">
            {signedIn ? (
              <>
                <Link href="/ranked" className={primary} data-testid="cta-primary">Play ranked</Link>
                <Link href="/solo" className={secondary}>Practice solo</Link>
              </>
            ) : (
              <>
                <Link href="/login?next=/ranked" className={primary} data-testid="cta-primary">Create an account</Link>
                <Link href="/solo" className={secondary}>Practice solo</Link>
              </>
            )}
          </div>
          <p className="text-sm text-neutral-500">Free. Desktop keyboard required to play.</p>
        </div>
        <DemoCubeLazy />
      </section>

      <section className="grid gap-6 md:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="flex flex-col gap-2 rounded-lg border border-neutral-500/20 p-5">
            <h2 className="font-semibold">{f.title}</h2>
            <p className="text-sm text-neutral-500">{f.body}</p>
          </div>
        ))}
      </section>

      {fastest && fastest.length > 0 && (
        <section className="flex flex-col gap-3" data-testid="landing-fastest">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-semibold">Fastest ranked singles</h2>
            <Link href="/leaderboard?tab=fastest" className="text-sm underline">Full leaderboard</Link>
          </div>
          <ol className="flex flex-col text-sm tabular-nums">
            {fastest.map((r, i) => (
              <li key={r.user_id} className="flex justify-between border-b border-neutral-500/20 py-2">
                <span><span className="mr-3 text-neutral-500">{i + 1}</span><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link></span>
                <span className="font-mono">{r.best_ms != null ? formatTime(r.best_ms) : "–"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
