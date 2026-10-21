import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatTime } from "@/lib/format";
import { headline, loadSharedResult } from "@/lib/share";

type Params = Promise<{ match: string; username: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { match, username } = await params;
  const r = await loadSharedResult(match, username);
  if (!r) return { title: "VirtualCubeLeague" };
  const title = headline(r);
  const description = `${r.timeMs != null ? formatTime(r.timeMs) : "DNF"} · rating ${Math.round(r.ratingBefore)} → ${Math.round(r.ratingAfter)} on VirtualCubeLeague`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default async function SharePage({ params }: { params: Params }) {
  const { match, username } = await params;
  const r = await loadSharedResult(match, username);
  if (!r) notFound();
  const delta = Math.round(r.ratingAfter) - Math.round(r.ratingBefore);
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-20 text-center" data-testid="share">
      <p className="text-sm text-neutral-500">Ranked match</p>
      <h1 className="text-3xl font-semibold">{headline(r)}</h1>
      <p className="font-mono text-6xl tabular-nums">{r.timeMs != null ? formatTime(r.timeMs) : "DNF"}</p>
      <p className="font-mono">
        {Math.round(r.ratingBefore)} → {Math.round(r.ratingAfter)}{" "}
        <span className={delta >= 0 ? "text-green-500" : "text-red-500"}>({delta >= 0 ? `+${delta}` : `−${-delta}`})</span>
      </p>
      <p className="text-sm text-neutral-500">vs a {Math.round(r.opponentRating)}-rated opponent, same scramble</p>
      <Link href="/" className="rounded-lg bg-neutral-900 px-6 py-3 font-semibold text-white dark:bg-white dark:text-black">
        Play on VirtualCubeLeague
      </Link>
    </div>
  );
}
