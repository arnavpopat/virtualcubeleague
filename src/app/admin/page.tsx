import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { FLAG_INFO, SUSPICIOUS_FLAGS } from "@/lib/flags";
import { formatTime } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { DailyReview } from "./DailyReview";

export const metadata: Metadata = { title: "Admin · VirtualCubeLeague", robots: { index: false } };

// Flagged solves for review (docs/SPEC.md § 4). solves.flags is hidden from users,
// so this reads with the service role after the admin check.
export default async function AdminPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireAdmin();
  const all = (await searchParams).all === "1";
  const admin = createAdminClient();
  let q = admin
    .from("solves")
    .select("id, mode, dnf, time_ms, qtm, tps, flags, created_at, profiles(username)")
    .order("created_at", { ascending: false })
    .limit(100);
  q = all ? q.not("flags", "eq", "{}") : q.overlaps("flags", SUSPICIOUS_FLAGS);
  const [{ data: solves }, { count: weeklyInterest }] = await Promise.all([
    q,
    admin.from("profiles").select("id", { count: "exact", head: true }).eq("settings->>notify_weekly", "true"),
  ]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl">Flagged solves</h1>
        <Link className="text-sm link" href={all ? "/admin" : "/admin?all=1"}>
          {all ? "Suspicious only" : "Show all flags (incl. timeouts, forfeits)"}
        </Link>
      </header>
      <p className="text-sm text-muted">
        Flags never block a solve; they mark it for review here. Latest 100.
      </p>
      <p className="text-sm text-muted" data-testid="admin-weekly-interest">
        Weekly Comp: {weeklyInterest ?? 0} {weeklyInterest === 1 ? "player wants" : "players want"} to be notified.
      </p>
      <DailyReview />
      <h2 className="text-xl">All flagged solves</h2>
      {!solves?.length ? (
        <p className="py-10 text-center text-muted" data-testid="admin-empty">Nothing flagged.</p>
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
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
