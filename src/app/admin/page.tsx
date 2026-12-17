import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { FLAG_INFO, SUSPICIOUS_FLAGS } from "@/lib/flags";
import { formatTime } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { pill } from "@/components/ui";
import { DailyReview } from "./DailyReview";
import { ReviewButtons, type Verdict } from "./ReviewButtons";

export const metadata: Metadata = { title: "Admin · VirtualCubeLeague", robots: { index: false } };

type View = "open" | "reviewed" | "all";
const VIEWS: { view: View; label: string; href: string }[] = [
  { view: "open", label: "To review", href: "/admin" },
  { view: "reviewed", label: "Reviewed", href: "/admin?view=reviewed" },
  { view: "all", label: "All flags (incl. timeouts, forfeits)", href: "/admin?view=all" },
];

// Flagged solves for review (docs/SPEC.md § 4). solves.flags is hidden from users,
// so this reads with the service role after the admin check.
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ view?: string; all?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const view: View = sp.view === "reviewed" || sp.view === "all" ? sp.view : sp.all === "1" ? "all" : "open";
  const admin = createAdminClient();
  let q = admin
    .from("solves")
    .select("id, mode, dnf, time_ms, qtm, tps, flags, created_at, profiles(username), solve_reviews(verdict)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (view === "open") q = q.overlaps("flags", SUSPICIOUS_FLAGS).is("solve_reviews", null);
  else if (view === "reviewed") q = q.not("solve_reviews", "is", null);
  else q = q.not("flags", "eq", "{}");
  const [{ data: solves }, { count: weeklyInterest }] = await Promise.all([
    q,
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("settings->>notify_weekly", "true"),
  ]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl">Flagged solves</h1>
      </header>
      <p className="text-sm text-muted">
        Flags never block a solve; they mark it for review here. <b className="font-medium text-fg">Approve</b> counts
        it as clean (Fastest leaderboard, ghost matches). <b className="font-medium text-fg">Remove</b> takes it off
        the leaderboards and the player&apos;s best single; match results and ratings stay. Latest 100.
      </p>
      <p className="text-sm text-muted" data-testid="admin-weekly-interest">
        Weekly Comp: {weeklyInterest ?? 0} {weeklyInterest === 1 ? "player wants" : "players want"} to be notified.
      </p>
      <DailyReview />
      <h2 className="text-xl">All flagged solves</h2>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Which solves">
        {VIEWS.map((v) => (
          <Link key={v.view} href={v.href} aria-current={view === v.view ? "page" : undefined} className={pill(view === v.view)}>
            {v.label}
          </Link>
        ))}
      </nav>
      {!solves?.length ? (
        <p className="py-10 text-center text-muted" data-testid="admin-empty">
          {view === "open" ? "Nothing left to review." : view === "reviewed" ? "Nothing reviewed yet." : "Nothing flagged."}
        </p>
      ) : (
        <table className="w-full text-sm tabular-nums" data-testid="admin-solves">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-2 font-normal">When</th>
              <th className="font-normal">Player</th>
              <th className="font-normal">Mode</th>
              <th className="text-right font-normal">Time</th>
              <th className="text-right font-normal">QTM</th>
              <th className="text-right font-normal">TPS</th>
              <th className="pl-4 font-normal">Flags</th>
              <th className="pl-4 text-right font-normal">Review</th>
            </tr>
          </thead>
          <tbody>
            {solves.map((s) => (
              <tr key={s.id} className="border-t border-line">
                <td className="py-2"><Link className="link" href={`/admin/solves/${s.id}`}>{new Date(s.created_at).toLocaleString()}</Link></td>
                <td className="font-mono">{s.profiles?.username ?? "–"}</td>
                <td>{s.mode}</td>
                <td className="text-right font-mono">{s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms)}</td>
                <td className="text-right font-mono">{s.qtm}</td>
                <td className="text-right font-mono">{s.tps?.toFixed(1) ?? "–"}</td>
                <td className="pl-4">
                  <span className="flex flex-wrap gap-1">
                    {s.flags.map((f) => (
                      <span key={f} title={FLAG_INFO[f]?.label ?? f}
                        className={`rounded border px-1.5 py-0.5 font-mono text-xs ${FLAG_INFO[f]?.suspicious ? "border-danger/40 text-danger" : "border-line-strong text-muted"}`}>
                        {f}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="pl-4 text-right">
                  <ReviewButtons solveId={s.id} verdict={(s.solve_reviews?.verdict ?? null) as Verdict} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
