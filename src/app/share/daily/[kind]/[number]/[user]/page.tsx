import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DAILY_TITLE } from "@/lib/daily/data";
import { ordinal, showAttempt, topPercent, wcaList } from "@/lib/daily/results";
import { loadSharedDaily } from "@/lib/daily/share";
import { formatTime } from "@/lib/format";
import { btn } from "@/components/ui";

type Params = Promise<{ kind: string; number: string; user: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { kind, number, user } = await params;
  const r = await loadSharedDaily(kind, number, user);
  if (!r) return { title: "VirtualCubeLeague" };
  const title = `${r.name}: ${DAILY_TITLE[r.kind]} #${r.number}`;
  const result = r.kind === "comp" ? `Ao5 ${r.average === "DNF" ? "DNF" : formatTime(r.average as number)}` : showAttempt(r.times[0]);
  const description = `${result} · ${ordinal(r.rank)} of ${r.total} · Top ${topPercent(r.rank, r.total)}% on VirtualCubeLeague`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default async function DailySharePage({ params }: { params: Params }) {
  const { kind, number, user } = await params;
  const r = await loadSharedDaily(kind, number, user);
  if (!r) notFound();
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-5 px-4 py-20 text-center" data-testid="share-daily">
      <p className="text-sm text-muted">{DAILY_TITLE[r.kind]} #{r.number}</p>
      <h1 className="text-3xl"><span className="font-mono">{r.name}</span> placed {ordinal(r.rank)} of {r.total}</h1>
      <p className="font-mono text-6xl tabular-nums">
        {r.kind === "comp" ? (r.average === "DNF" ? "DNF" : formatTime(r.average as number)) : showAttempt(r.times[0])}
      </p>
      {r.kind === "comp" ? (
        <p className="font-mono text-muted">{wcaList(r.times).map((t) => t.text).join("  ")}</p>
      ) : (
        r.times[0] !== null && <p className="text-muted">{r.qtm} moves · {(r.tps ?? 0).toFixed(1)} TPS</p>
      )}
      <p>Top {topPercent(r.rank, r.total)}%</p>
      <Link href={`/daily/${r.kind}`} className={btn("accent", "lg")}>Play today&apos;s {DAILY_TITLE[r.kind]}</Link>
    </div>
  );
}
