import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type LogEntry, verify } from "@/engine";
import { requireAdmin } from "@/lib/admin";
import { FLAG_INFO } from "@/lib/flags";
import { formatTime } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewButtons, type Verdict } from "../../ReviewButtons";
import { AdminReplay } from "./AdminReplay";

export const metadata: Metadata = { title: "Solve review · VirtualCubeLeague", robots: { index: false } };

export default async function AdminSolvePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data: s } = await createAdminClient()
    .from("solves")
    .select("id, mode, dnf, time_ms, qtm, htm, tps, inspection_ms, flags, scramble, moves, match_id, room_round_id, created_at, profiles(username), solve_reviews(verdict)")
    .eq("id", id)
    .maybeSingle();
  if (!s) notFound();
  const moves = (s.moves ?? []) as unknown as LogEntry[];
  const v = moves.length ? verify(s.scramble, moves) : null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <Link href="/admin" className="text-sm link">← Flagged solves</Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl">
          <span className="font-mono">{s.profiles?.username ?? "–"}</span> · {s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms)}
        </h1>
        <p className="text-sm text-muted">{s.mode} · {new Date(s.created_at).toLocaleString()}</p>
        <div className="mt-2"><ReviewButtons solveId={s.id} verdict={(s.solve_reviews?.verdict ?? null) as Verdict} /></div>
      </header>

      <ul className="flex flex-col gap-1 text-sm" data-testid="flag-list">
        {s.flags.map((f) => (
          <li key={f}>
            <span className={`font-mono ${FLAG_INFO[f]?.suspicious ? "text-danger" : "text-muted"}`}>{f}</span>
            {" "}{FLAG_INFO[f]?.label ?? ""}
          </li>
        ))}
      </ul>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm sm:grid-cols-4">
        <dt className="text-muted">QTM / HTM</dt><dd>{s.qtm} / {s.htm}</dd>
        <dt className="text-muted">TPS</dt><dd>{s.tps?.toFixed(2) ?? "–"}</dd>
        <dt className="text-muted">Peak TPS (2s)</dt><dd>{v?.ok ? v.peak_tps_2s.toFixed(2) : "–"}</dd>
        <dt className="text-muted">Inspection (client)</dt><dd>{s.inspection_ms != null ? formatTime(s.inspection_ms) : "–"}</dd>
      </dl>

      <p className="font-mono text-sm text-muted">{s.scramble}</p>
      {moves.length > 0 ? <AdminReplay scramble={s.scramble} moves={moves} dnf={s.dnf} /> : <p className="text-muted">No moves recorded (DNF).</p>}
      {moves.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Move log ({moves.length})</summary>
          <p className="mt-2 break-words font-mono text-xs">{moves.map((m) => `${m.m}@${Math.round(m.t)}`).join("  ")}</p>
        </details>
      )}
    </div>
  );
}
