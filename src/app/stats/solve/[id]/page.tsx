import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChallengeButton } from "@/components/ChallengeButton";
import type { LogEntry } from "@/engine";
import { formatTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { SolveReplay } from "./SolveReplay";

export const metadata: Metadata = { title: "Solve · VirtualCubeLeague" };

// One solve: time, moves, TPS and the replay (free). RLS decides who can see it: your own, or
// one you're allowed to replay (a resolved opponent's, a finished Daily, a challenge).
export default async function SolvePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: s } = await supabase
    .from("solves").select("id, user_id, mode, dnf, time_ms, qtm, htm, tps, inspection_ms, scramble, moves, created_at").eq("id", id).maybeSingle();
  if (!s) notFound();
  const mine = s.user_id === user?.id;
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-5 px-4 py-10" data-testid="solve-page">
      <p className="self-start text-sm text-muted"><Link className="hover:underline" href="/stats/history">← Solve history</Link></p>
      <p className="text-sm capitalize text-muted">{s.mode} · {new Date(s.created_at).toLocaleString()}</p>
      <p className="font-mono text-6xl font-semibold tabular-nums">{s.dnf || s.time_ms === null ? "DNF" : formatTime(s.time_ms)}</p>
      {!s.dnf && (
        <p className="text-muted">
          {s.qtm} moves (QTM) · {s.htm} HTM · {s.tps?.toFixed(2) ?? "–"} TPS
          {s.inspection_ms !== null && ` · ${(s.inspection_ms / 1000).toFixed(1)}s inspection`}
        </p>
      )}
      <p className="font-mono text-sm text-muted">{s.scramble}</p>
      <SolveReplay scramble={s.scramble} moves={(s.moves ?? []) as unknown as LogEntry[]} dnf={s.dnf} />
      {mine && !s.dnf && <ChallengeButton solveId={s.id} />}
    </div>
  );
}
