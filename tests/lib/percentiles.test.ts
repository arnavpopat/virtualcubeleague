import { describe, expect, it } from "vitest";
import { topPercent } from "@/lib/stats/usePercentiles";

describe("topPercent", () => {
  it("is the share of players at or above you, rounded up", () => {
    expect(topPercent({ rank: 1, of: 10 })).toBe(10);
    expect(topPercent({ rank: 3, of: 25 })).toBe(12);
    expect(topPercent({ rank: 25, of: 25 })).toBe(100);
  });
  it("never says Top 0%", () => {
    expect(topPercent({ rank: 1, of: 1000 })).toBe(1);
  });
});
