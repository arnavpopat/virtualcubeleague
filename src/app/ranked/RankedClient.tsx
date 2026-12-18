"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PlayFriend } from "@/components/PlayFriend";
import { PlayerLink } from "@/components/PlayerLink";
import { RatingDelta } from "@/components/RatingDelta";
import type { MatchRow } from "@/lib/ranked/data";
import { enqueueRanked } from "@/lib/ranked/enqueue";
import { useHydrated } from "@/lib/useHydrated";
import { ChevronRight, Crown } from "@/components/icons";
import { btn } from "@/components/ui";
import type { HistoryRow } from "@/lib/ratingHistory";
import { RankCard, type RankStats } from "./RankCard";
import { RatingHistory } from "./RatingHistory";

interface Props {
  userId: string;
  stats: RankStats;
  history: HistoryRow[];
  joinedAt: string;
  matches: MatchRow[];
}

export function RankedClient({ userId, stats, history, joinedAt, matches }: Props) {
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

  // "Continue" only once I've pressed Start (the scramble is revealed and the clock is running).
  // Find match alone just holds a match for me; enqueue returns it again, and it lapses after 10 min.
  const started = matches.some((m) => (m.status === "open" || m.status === "both_claimed") && m.my_started_at && !m.my_finished_at);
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

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10">
      <RankCard s={stats} />

      <section className="mx-auto flex w-full max-w-lg flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <button
              onClick={play} disabled={busy || !hydrated} data-testid="play-ranked"
              className={btn("accent", "lg", "w-full")}
            >
              <Crown size={18} />
              {busy ? "Finding a match…" : started ? "Continue your match" : "Find match"}
            </button>
            {error && <p className="text-sm text-danger">{error}</p>}
          </div>
          <PlayFriend />
        </div>
        <p className="text-center text-xs text-muted">
          <span className="font-medium text-fg">Find match:</span> rated, one solve on the same scramble as your opponent.{" "}
          <span className="font-medium text-fg">Play a friend:</span> live room with an invite link, unrated.
        </p>
      </section>

      <RatingHistory rows={history} rating={stats.rating} joinedAt={joinedAt} />

      {waiting.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg">Waiting for results</h2>
          <ul className="text-sm" data-testid="waiting">
            {waiting.map((m) => (
              <li key={m.id} className="flex justify-between border-b border-line py-2">
                <Link className="link" href={`/ranked/m/${m.id}`}>
                  {m.opponent?.username ? `vs ${m.opponent.username}` : m.ghost ? `vs ${m.ghost.username}'s ghost` : "Waiting for an opponent"}
                </Link>
                <span className="text-muted">
                  {m.status === "open" ? (m.ghost ? "unrated until claimed, or 24h" : "not claimed yet") : "opponent still to play"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-lg">Recent matches</h2>
        {done.length === 0 ? (
          <p className="text-sm text-muted">No finished matches yet.</p>
        ) : (
          <ul className="text-sm" data-testid="recent">
            {done.map((m) => (
              <li key={m.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-line py-2">
                <span>
                  {m.status === "resolved"
                    ? m.resolved_vs_ghost
                      ? <>vs <PlayerLink username={m.ghost?.profile}>{m.ghost?.username ?? "a player"}</PlayerLink>&apos;s ghost</>
                      : <>vs <PlayerLink username={m.opponent?.username}>{m.opponent?.username ?? "?"}</PlayerLink></>
                    : <span className="text-muted">{m.status === "bye" ? "Bye (unclaimed)" : "Cancelled"}</span>}
                </span>
                <span className="font-mono">
                  {m.status === "resolved" ? (m.outcome ?? (m.winner === null ? "draw" : m.winner === userId ? "win" : "loss")) : ""}
                </span>
                <span className="w-12 text-right">{m.delta && <RatingDelta before={m.delta.before} after={m.delta.after} />}</span>
                <Link href={`/ranked/m/${m.id}`} className="inline-flex items-center text-muted hover:text-fg" data-testid="recent-match">
                  {m.status === "resolved" ? "Watch replay" : "Details"}<ChevronRight size={14} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
