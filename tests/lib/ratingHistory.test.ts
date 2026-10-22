import { describe, expect, it } from "vitest";
import { type HistoryRow, historySummary, rangePoints } from "@/lib/ratingHistory";

const NOW = Date.parse("2026-10-21T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const ROWS: HistoryRow[] = [
  { outcome: "win", rating_before: 1500, rating_after: 1560, created_at: ago(60) },
  { outcome: "win", rating_before: 1560, rating_after: 1660, created_at: ago(20) },
  { outcome: "loss", rating_before: 1660, rating_after: 1600, created_at: ago(3) },
  { outcome: "win", rating_before: 1600, rating_after: 1639, created_at: ago(0.01) },
];

describe("rangePoints", () => {
  it("all time starts at the first rating, from the given start date", () => {
    const p = rangePoints(ROWS, "all", "2026-01-01T00:00:00Z", NOW);
    expect(p.map((x) => x.rating)).toEqual([1500, 1560, 1660, 1600, 1639]);
    expect(p[0]).toEqual({ rating: 1500, at: "2026-01-01T00:00:00Z", outcome: null });
  });

  it("7 and 30 days start at the rating before the first match in the range", () => {
    expect(rangePoints(ROWS, "7d", "", NOW).map((x) => x.rating)).toEqual([1660, 1600, 1639]);
    expect(rangePoints(ROWS, "30d", "", NOW).map((x) => x.rating)).toEqual([1560, 1660, 1600, 1639]);
    expect(rangePoints(ROWS, "7d", "", NOW)[0].at).toBe(ago(7));
  });

  it("is empty when no matches fall in the range", () => {
    expect(rangePoints(ROWS.slice(0, 1), "30d", "", NOW)).toEqual([]);
    expect(rangePoints([], "all", "", NOW)).toEqual([]);
  });
});

describe("historySummary", () => {
  it("change this week and month, and the peak", () => {
    expect(historySummary(ROWS, 1639, NOW)).toEqual({ week: -21, month: 79, peak: 1660 });
  });

  it("no matches: no change, peak is the current rating", () => {
    expect(historySummary([], 1500, NOW)).toEqual({ week: 0, month: 0, peak: 1500 });
  });

  it("the starting rating counts toward the peak", () => {
    expect(historySummary([{ outcome: "loss", rating_before: 1500, rating_after: 1450, created_at: ago(1) }], 1450, NOW).peak).toBe(1500);
  });
});
