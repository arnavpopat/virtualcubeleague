import { describe, expect, it } from "vitest";
import { MAX_WEIGHT, MIN_WEIGHT, type SmartInput, smartWeights, weightedPick } from "@/lib/trainer/smart";

const input = (m: Record<string, Partial<SmartInput>>) => (id: string): SmartInput => ({ mean: null, failRate: 0, learning: false, ...m[id] });

describe("smartWeights", () => {
  it("1 + z(avg) + 2·fail rate + learning bonus", () => {
    // means 1000 / 2000 / 3000: z = -1.2247, 0, +1.2247
    const w = smartWeights(["a", "b", "c"], input({ a: { mean: 1000 }, b: { mean: 2000, failRate: 0.25 }, c: { mean: 3000, learning: true } }));
    expect(w.get("a")).toBe(MIN_WEIGHT); // 1 - 1.22 < 0.25
    expect(w.get("b")).toBeCloseTo(1.5, 6);
    expect(w.get("c")).toBeCloseTo(Math.min(MAX_WEIGHT, 2 + Math.sqrt(1.5)), 6);
  });

  it("clamps to [0.25, 4]", () => {
    const w = smartWeights(["a", "b", "c", "d"], input({
      a: { mean: 100 }, b: { mean: 100 }, c: { mean: 100 }, d: { mean: 9000, failRate: 1, learning: true },
    }));
    expect(w.get("a")).toBeGreaterThanOrEqual(MIN_WEIGHT);
    expect(w.get("d")).toBe(MAX_WEIGHT);
    const low = smartWeights(["a", "b"], input({ a: { mean: 0 }, b: { mean: 10_000 } }));
    expect(low.get("a")).toBe(MIN_WEIGHT); // 1 - 1 = 0, clamped
  });

  it("untried cases and a single timed case get z = 0", () => {
    expect(smartWeights(["a", "b"], input({ a: { mean: 1500 } })).get("b")).toBe(1);
    expect(smartWeights(["a"], input({ a: { mean: 1500, learning: true } })).get("a")).toBe(2);
  });
});

describe("weightedPick", () => {
  const weights = new Map([["a", 1], ["b", 3]]);

  it("picks in proportion to weight", () => {
    expect(weightedPick(["a", "b"], weights, () => 0)).toBe("a");
    expect(weightedPick(["a", "b"], weights, () => 0.24)).toBe("a");
    expect(weightedPick(["a", "b"], weights, () => 0.26)).toBe("b");
    expect(weightedPick(["a", "b"], weights, () => 0.999)).toBe("b");
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const n = Array.from({ length: 4000 }, () => weightedPick(["a", "b"], weights, rnd)).filter((x) => x === "b").length;
    expect(n / 4000).toBeGreaterThan(0.7);
    expect(n / 4000).toBeLessThan(0.8);
  });

  it("never repeats the case just drilled, unless it's the only one", () => {
    for (const r of [0, 0.5, 0.99]) expect(weightedPick(["a", "b"], weights, () => r, "b")).toBe("a");
    expect(weightedPick(["a"], weights, () => 0.5, "a")).toBe("a");
    expect(weightedPick(["x"], new Map(), () => 0.5)).toBe("x"); // missing weight counts as 1
  });
});

describe("withAttempt / failRate", () => {
  it("adds the newest attempt: best, ao12 over the last 12 successes, outcomes for the fail rate", async () => {
    const { EMPTY, failRate, withAttempt } = await import("@/lib/trainer/useTrainerData");
    let s = EMPTY;
    for (let i = 0; i < 14; i++) s = withAttempt(s, 1000 + i * 100, true); // 1000 … 2300
    s = withAttempt(s, 0, false);
    expect(s.attempts).toBe(15);
    expect(s.best).toBe(1000);
    expect(s.recent[0]).toBe(2300);
    expect(s.ao12).toBe((1200 + 2300) / 2); // the last 12 successes: 1200 … 2300
    expect(s.outcomes).toHaveLength(12);
    expect(s.outcomes[0]).toBe(false);
    expect(failRate(s)).toBeCloseTo(1 / 12, 6);
    expect(failRate(EMPTY)).toBe(0);
    expect(EMPTY.attempts).toBe(0); // not mutated
  });
});
