import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CfopBreakdown } from "@/components/CfopBreakdown";
import { ChallengeButton } from "@/components/ChallengeButton";
import { PremiumLocked } from "@/components/PremiumLocked";
import type { LogEntry } from "@/engine";
import type { StageSplit } from "@/engine/analysis";
import { formatTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { SolveReplay } from "./SolveReplay";

export const metadata: Metadata = { title: "Solve · VirtualCubeLeague" };

// One solve: time, moves, TPS and the replay (free). RLS decides who can see it: your own, or
// one you're allowed to replay (a resolved opponent's, a finished Daily, a challenge). With
// Premium, also the CFOP breakdown and the Move log (new_docs/SPEC_2.md § 2.3, § 2.5): the
// analysis row comes only through RLS (has_premium), and the Move log is rendered only here on
// the server for premium players. Free players get locked cards instead.
export default async function SolvePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: s } = await supabase
    .from("solves").select("id, user_id, mode, dnf, time_ms, qtm, htm, tps, inspection_ms, scramble, moves, created_at").eq("id", id).maybeSingle();
  if (!s) notFound();
  const mine = s.user_id === user?.id;
  const { data: teaser } = user ? await supabase.rpc("analysis_teaser") : { data: null };
  const premium = Boolean(teaser?.[0]?.premium);
  const analyzed = Number(teaser?.[0]?.analyzed_solves ?? 0);
  const { data: a } = premium && !s.dnf
    ? await supabase.from("solve_analysis")
      .select("method, cross_face, stages, cross_ms, f2l_ms, oll_ms, pll_ms, oll_case, pll_case").eq("solve_id", s.id).maybeSingle()
    : { data: null };
  const analysis = a && { ...a, stages: a.stages as unknown as StageSplit[] };
  const moves = (s.moves ?? []) as unknown as LogEntry[];
  const yours = mine && analyzed > 0 ? ` You have ${analyzed} analyzed ${analyzed === 1 ? "solve" : "solves"} waiting.` : "";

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
      {!s.dnf && moves.length > 0 && (premium ? (
        analysis
          ? <CfopBreakdown analysis={analysis} inspectionMs={s.inspection_ms} />
          : <p className="text-sm text-muted" data-testid="not-analyzed">This solve hasn&apos;t been analyzed yet. Check back in a minute.</p>
      ) : (
        <PremiumLocked
          testId="locked-splits" title="See your splits"
          body={`Cross, each F2L pair, OLL and PLL: time, moves, TPS and recognition pauses, plus which cases came up.${yours}`}
        />
      ))}
      <SolveReplay
        scramble={s.scramble} moves={moves} dnf={s.dnf}
        log={premium && !s.dnf ? {
          stages: analysis?.method === "cfop" ? analysis.stages : null,
          cases: { oll: analysis?.oll_case ?? null, pll: analysis?.pll_case ?? null },
          timeMs: s.time_ms ?? 0,
          qtm: s.qtm,
        } : null}
      />
      {!premium && !s.dnf && moves.length > 0 && (
        <PremiumLocked
          testId="locked-move-log" title="Move log"
          body="Every move with its timing, your pauses highlighted, TPS over the solve, and a reconstruction to copy."
        />
      )}
      {mine && !s.dnf && <ChallengeButton solveId={s.id} />}
    </div>
  );
}
