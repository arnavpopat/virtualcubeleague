// Rating history for the Ranked page: chart points for a time range, and the
// change over the last 7 / 30 days plus the peak rating.
import type { RatingPoint } from "@/components/RatingChart";

export interface HistoryRow {
  outcome: string | null;
  rating_before: number;
  rating_after: number;
  created_at: string;
}

export type HistoryRange = "7d" | "30d" | "all";
export const RANGES: { id: HistoryRange; label: string; days: number | null }[] = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "all", label: "All time", days: null },
];

const DAY_MS = 86_400_000;

/** Rows (oldest first) from the last `days` days; all rows when days is null. */
function since(rows: readonly HistoryRow[], days: number | null, now: number): HistoryRow[] {
  if (days === null) return [...rows];
  const from = now - days * DAY_MS;
  return rows.filter((r) => new Date(r.created_at).getTime() >= from);
}

/**
 * Chart points for a range: the rating at the start of the range, then one point per match.
 * Empty when there were no matches in the range.
 */
export function rangePoints(rows: readonly HistoryRow[], range: HistoryRange, startAt: string, now = Date.now()): RatingPoint[] {
  const days = RANGES.find((r) => r.id === range)!.days;
  const inRange = since(rows, days, now);
  if (!inRange.length) return [];
  const at = days === null ? startAt : new Date(now - days * DAY_MS).toISOString();
  return [
    { rating: inRange[0].rating_before, at, outcome: null },
    ...inRange.map((r) => ({ rating: r.rating_after, at: r.created_at, outcome: r.outcome })),
  ];
}

export interface HistorySummary {
  week: number;
  month: number;
  peak: number;
}

/** Rating change over the last 7 and 30 days, and the highest rating ever held. */
export function historySummary(rows: readonly HistoryRow[], current: number, now = Date.now()): HistorySummary {
  const change = (days: number) => {
    const r = since(rows, days, now);
    return r.length ? r[r.length - 1].rating_after - r[0].rating_before : 0;
  };
  const peak = rows.reduce((m, r) => Math.max(m, r.rating_after), rows.length ? rows[0].rating_before : current);
  return { week: change(7), month: change(30), peak };
}
