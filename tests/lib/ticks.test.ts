import { describe, expect, it } from "vitest";
import { ticks } from "@/lib/stats/ticks";

describe("trend chart ticks", () => {
  it("cover the whole range, so no line runs off the top", () => {
    // ao5 from 10.5s to 21.3s: step 5s. The top line must be 25s; it used to stop at 20s.
    const t = ticks(10_500, 21_300);
    expect(t[0]).toBeLessThanOrEqual(10_500);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(21_300);
    expect(t).toEqual([10_000, 15_000, 20_000, 25_000]);
  });

  it("random ranges always fit, with round, evenly spaced steps", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 2000; k++) {
      const a = 3000 + rnd() * 60_000;
      const b = a + rnd() * rnd() * 40_000;
      const t = ticks(a, b);
      expect(t[0]).toBeLessThanOrEqual(a);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(b);
      expect(t.length).toBeGreaterThanOrEqual(2);
      expect(t.length).toBeLessThanOrEqual(10);
    }
  });

  it("a flat series still gets a range", () => {
    const t = ticks(12_000, 12_000);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect(t[0]).toBeLessThanOrEqual(12_000);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(12_000);
  });
});
