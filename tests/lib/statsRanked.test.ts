import { describe, expect, it } from "vitest";
import { type RankedGame, bandOf, byBand, margins } from "@/lib/stats/ranked";

const g = (diff: number, outcome: RankedGame["outcome"], myMs: number | null = 10000, theirMs: number | null = 11000): RankedGame =>
  ({ myRating: 1500, oppRating: 1500 + diff, outcome, myMs, theirMs });

describe("bandOf", () => {
  it.each([[-300, 0], [-201, 0], [-200, 1], [-51, 1], [-50, 2], [0, 2], [50, 2], [51, 3], [200, 3], [201, 4]])("%i -> band %i", (d, b) => {
    expect(bandOf(d)).toBe(b);
  });
});

describe("byBand", () => {
  it("counts games per band; draws are half a win", () => {
    const rows = byBand([g(0, "win"), g(10, "loss"), g(-20, "draw"), g(300, "loss")]);
    expect(rows[2]).toMatchObject({ games: 3, wins: 1, losses: 1, draws: 1, winRate: 0.5 });
    expect(rows[4]).toMatchObject({ games: 1, winRate: 0 });
    expect(rows[0].winRate).toBeNull();
  });
});

describe("margins", () => {
  it("1-second buckets of my time minus theirs; DNFs apart", () => {
    const m = margins([
      g(0, "win", 10000, 16000),   // 6s faster
      g(0, "win", 10000, 10500),   // 0.5s faster
      g(0, "loss", 11200, 10000),  // 1.2s slower
      g(0, "loss", 20000, 10000),  // 10s slower
      g(0, "loss", null, 10000),   // my DNF
      g(0, "win", 10000, null),    // their DNF
    ]);
    const by = Object.fromEntries(m.buckets.map((b) => [b.label, b.count]));
    expect(by["5s+ faster"]).toBe(1);
    expect(by["0–1s faster"]).toBe(1);
    expect(by["1–2s slower"]).toBe(1);
    expect(by["5s+ slower"]).toBe(1);
    expect(m.myDnf).toBe(1);
    expect(m.theirDnf).toBe(1);
    expect(m.buckets.reduce((a, b) => a + b.count, 0)).toBe(4);
  });
  it("exact whole seconds: 2s faster is in 1–2s faster, 2s slower is in 2–3s slower", () => {
    const m = margins([g(0, "win", 10000, 12000), g(0, "loss", 12000, 10000)]);
    const by = Object.fromEntries(m.buckets.map((b) => [b.label, b.count]));
    expect(by["1–2s faster"]).toBe(1);
    expect(by["2–3s slower"]).toBe(1);
  });
});
