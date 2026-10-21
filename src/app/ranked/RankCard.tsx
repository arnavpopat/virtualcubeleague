// The rating card at the top of /ranked: rating and tier, leaderboard place,
// progress to the next tier, and match stats.
import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight, Trophy } from "@/components/icons";
import { card } from "@/components/ui";
import { tierFor } from "@/lib/tiers";

export interface RankStats {
  rating: number;
  rd: number;
  provisional: boolean;
  /** 1-based place on the rating leaderboard, or null when not listed. */
  rank: number | null;
  matches: number;
  wins: number;
  streak: number;
  bestStreak: number;
}

export function RankCard({ s }: { s: RankStats }) {
  const { tier, next, progress, toNext } = tierFor(s.rating);
  const color = { "--tier-l": tier.light, "--tier-d": tier.dark } as CSSProperties;
  const winRate = s.matches ? `${((s.wins / s.matches) * 100).toFixed(1)}%` : "–";
  const place = s.rank ? `#${s.rank}` : s.provisional ? "Provisional" : "100+";

  return (
    <section className={`${card} flex flex-col gap-6 p-6 sm:p-8`} style={color} data-testid="rank-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-5xl font-bold tabular-nums tracking-tight sm:text-6xl" data-testid="rank-rating">
            {Math.round(s.rating).toLocaleString("en-US")}
          </div>
          <div className="mt-1 text-xl font-semibold text-[var(--tier-l)] dark:text-[var(--tier-d)]" data-testid="rank-tier">
            {tier.name}
          </div>
          <div className="mt-1 whitespace-nowrap font-mono text-xs text-muted">±{s.rd}{s.provisional && " · provisional"}</div>
        </div>
        <Link
          href="/leaderboard"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border-2 border-line-strong bg-surface-2 px-3 py-2 text-base font-semibold sm:gap-2 sm:px-4 sm:py-2.5 sm:text-lg tabular-nums transition-[background-color,transform] duration-150 hover:bg-line active:scale-[0.97]"
          aria-label={s.rank ? `Leaderboard place ${s.rank}` : "Leaderboard"}
          data-testid="rank-place"
        >
          <Trophy size={22} className="text-amber-600 dark:text-amber-400" />
          <span className={s.rank ? "" : "text-sm text-muted sm:text-base"}>{place}</span>
          <ChevronRight size={18} className="text-muted" />
        </Link>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex justify-between gap-4 text-sm">
          <span className="text-muted">{next ? `Progress to ${next.name}` : "Top tier"}</span>
          <span className="font-semibold tabular-nums" data-testid="rank-to-next">{next ? `${toNext} pts to go` : "Max"}</span>
        </div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line ring-inset"
          role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}
          aria-label={next ? `Progress to ${next.name}` : "Top tier"}
        >
          <div className="h-full rounded-full bg-[var(--tier-l)] dark:bg-[var(--tier-d)]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-y-5 border-t border-line pt-6 text-center sm:grid-cols-4" data-testid="rank-stats">
        <Stat id="matches" label="Matches" value={String(s.matches)} />
        <Stat id="win-rate" label="Win rate" value={winRate} />
        <Stat id="streak" label="Streak" value={String(s.streak)} />
        <Stat id="best-streak" label="Best streak" value={String(s.bestStreak)} />
      </dl>
    </section>
  );
}

function Stat({ id, label, value }: { id: string; label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-1">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums" data-testid={`stat-${id}`}>{value}</dd>
    </div>
  );
}
