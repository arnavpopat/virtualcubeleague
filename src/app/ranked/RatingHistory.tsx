"use client";

// "Rating history" on the Ranked page: the rating chart over 7 days, 30 days or all
// time, with this week's and this month's change and the peak rating top right.
import { useState } from "react";
import { RatingChart } from "@/components/RatingChart";
import { card, pill } from "@/components/ui";
import { type HistoryRange, type HistoryRow, RANGES, historySummary, rangePoints } from "@/lib/ratingHistory";

interface Props {
  rows: HistoryRow[];
  rating: number;
  /** Account creation: where the all-time line starts. */
  joinedAt: string;
}

export function RatingHistory({ rows, rating, joinedAt }: Props) {
  const [range, setRange] = useState<HistoryRange>("30d");
  const summary = historySummary(rows, rating);
  const points = rangePoints(rows, range, joinedAt);
  const label = RANGES.find((r) => r.id === range)!.label.toLowerCase();

  return (
    <section className={`${card} flex flex-col gap-4 p-5`} data-testid="rating-history">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Rating history</h2>
          <div className="flex gap-1.5" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button
                key={r.id} onClick={() => setRange(r.id)} aria-pressed={range === r.id} data-testid={`range-${r.id}`}
                className={pill(range === r.id, "px-3 py-1 text-xs")}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <dl className="flex gap-5 text-right">
          <Change id="week" label="This week" value={summary.week} />
          <Change id="month" label="This month" value={summary.month} />
          <div className="flex flex-col-reverse">
            <dt className="text-xs text-muted">Peak</dt>
            <dd className="text-lg font-bold tabular-nums" data-testid="hist-peak">{Math.round(summary.peak).toLocaleString("en-US")}</dd>
          </div>
        </dl>
      </div>
      <RatingChart
        points={points} title={`Rating, ${label}`} hideTitle
        empty={range === "all" ? "Your rating history appears after your first ranked match." : `No ranked matches in the last ${label}.`}
      />
    </section>
  );
}

function Change({ id, label, value }: { id: string; label: string; value: number }) {
  const v = Math.round(value);
  const tone = v > 0 ? "text-success" : v < 0 ? "text-danger" : "text-muted";
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-lg font-bold tabular-nums ${tone}`} data-testid={`hist-${id}`}>
        {v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "±0"}
      </dd>
    </div>
  );
}
