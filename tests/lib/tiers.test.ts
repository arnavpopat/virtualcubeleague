import { describe, expect, it } from "vitest";
import { tierFor, winStreaks } from "@/lib/tiers";

describe("tierFor", () => {
  it.each([
    [1639, "Advanced", "Expert", 161],
    [1500, "Skilled", "Advanced", 100],
    [1600, "Advanced", "Expert", 200],
    [1599.2, "Skilled", "Advanced", 1],
    [999, "Beginner", "Novice", 1],
    [2350, "Grandmaster", null, 0],
  ])("%d → %s (next %s, %d to go)", (rating, name, next, toNext) => {
    const t = tierFor(rating);
    expect(t.tier.name).toBe(name);
    expect(t.next?.name ?? null).toBe(next);
    expect(t.toNext).toBe(toNext);
  });

  it("progress through the band", () => {
    expect(tierFor(1639).progress).toBeCloseTo(0.195, 3); // the sample: 39 of 200 into Advanced
    expect(tierFor(1500).progress).toBeCloseTo(0.5, 6);
    expect(tierFor(2400).progress).toBe(1);
    expect(tierFor(500).progress).toBe(0);
  });
});

describe("winStreaks", () => {
  it("counts the current and best run of wins; draws and losses end a run", () => {
    expect(winStreaks([])).toEqual({ current: 0, best: 0 });
    expect(winStreaks(["win", "win", "loss", "win", "win", "win", "draw", "win"])).toEqual({ current: 1, best: 3 });
    expect(winStreaks(["loss", "win", "win"])).toEqual({ current: 2, best: 2 });
  });
});
