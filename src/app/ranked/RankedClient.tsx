"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreateRoom } from "@/components/CreateRoom";
import { RatingDelta } from "@/components/RatingDelta";
import { effectiveRd, isProvisional } from "@/lib/rating";
import type { MatchRow } from "@/lib/ranked/data";
import { enqueueRanked } from "@/lib/ranked/enqueue";
import { useHydrated } from "@/lib/useHydrated";

interface Props {
  userId: string;
  profile: { username: string | null; rating: number; rd: number; rating_updated_at: string | null; wins: number; losses: number; draws: number };
  matches: MatchRow[];
}

export function RankedClient({ userId, profile, matches }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pending matches resolve in the background; poll while this page is open.
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 10_000);
    return () => clearInterval(id);
  }, [router]);

  const unfinished = matches.find((m) => (m.status === "open" || m.status === "both_claimed") && !m.my_finished_at);
  const waiting = matches.filter((m) => (m.status === "open" || m.status === "both_claimed") && m.my_finished_at);
  const done = matches.filter((m) => m.status === "resolved" || m.status === "bye" || m.status === "cancelled");

  const play = async () => {
    setBusy(true);
    setError(null);
    const r = await enqueueRanked();
    if ("error" in r) {
      setError(r.error);
      setBusy(false);
      return;
    }
    router.push(`/ranked/m/${r.id}`);
  };

  const rd = Math.round(effectiveRd(profile.rd, profile.rating_updated_at));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10">
      <section className="flex flex-col items-center gap-4 text-center">
        <div className="font-mono text-sm text-neutral-500">
          {profile.username} · {Math.round(profile.rating)} ±{rd}
          {isProvisional(profile.rd, profile.rating_updated_at) && " · provisional"}
        </div>
        <button
          onClick={play} disabled={busy || !hydrated} data-testid="play-ranked"
          className="rounded-lg bg-neutral-900 px-10 py-4 text-lg font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-black"
        >
          {busy ? "Finding a match…" : unfinished ? "Continue your match" : "Play ranked"}
        </button>
        <p className="max-w-md text-sm text-neutral-500">
          One solve, same scramble as your opponent. They may have already played it, or will play it later.
        </p>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </section>

      <CreateRoom />

      {waiting.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Waiting for results</h2>
          <ul className="text-sm" data-testid="waiting">
            {waiting.map((m) => (
              <li key={m.id} className="flex justify-between border-b border-neutral-500/20 py-2">
                <Link className="underline" href={`/ranked/m/${m.id}`}>
                  {m.opponent?.username ? `vs ${m.opponent.username}` : "Waiting for an opponent"}
                </Link>
                <span className="text-neutral-500">{m.status === "open" ? "not claimed yet" : "opponent still to play"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Recent matches</h2>
        {done.length === 0 ? (
          <p className="text-sm text-neutral-500">No finished matches yet.</p>
        ) : (
          <ul className="text-sm" data-testid="recent">
            {done.map((m) => (
              <li key={m.id} className="grid grid-cols-[1fr_auto_auto] gap-4 border-b border-neutral-500/20 py-2">
                <Link className="underline" href={`/ranked/m/${m.id}`}>
                  {m.status === "resolved" ? `vs ${m.opponent?.username ?? "?"}` : m.status === "bye" ? "Bye (unclaimed)" : "Cancelled"}
                </Link>
                <span className="font-mono">
                  {m.status === "resolved" ? (m.winner === null ? "draw" : m.winner === userId ? "win" : "loss") : ""}
                </span>
                <span className="w-12 text-right">{m.delta && <RatingDelta before={m.delta.before} after={m.delta.after} />}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
