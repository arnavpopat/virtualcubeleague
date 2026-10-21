import { describe, expect, it } from "vitest";
import { countHtm, countQtm, minIntervalStdDev, normalizeLog, peakTps, tps, type LogEntry } from "@/engine";

const evenly = (moves: string[], every: number): LogEntry[] => moves.map((m, i) => ({ m, t: i * every }));

describe("log helpers", () => {
  it("normalizes raw timestamps so the first move is t=0", () => {
    expect(normalizeLog([])).toEqual([]);
    expect(normalizeLog([{ m: "R", t: 1000.5 }, { m: "U", t: 1100.5 }])).toEqual([
      { m: "R", t: 0 },
      { m: "U", t: 100 },
    ]);
  });

  it("counts QTM and HTM per docs/CUBE_ENGINE.md § 2", () => {
    const log = evenly(["R", "U2", "M", "x", "r'"], 100);
    expect(countQtm(log)).toBe(1 + 2 + 2 + 0 + 1);
    expect(countHtm(log)).toBe(1 + 1 + 2 + 0 + 1);
  });

  it("computes TPS, and 0 when no time passed", () => {
    expect(tps(30, 10_000)).toBe(3);
    expect(tps(5, 0)).toBe(0);
  });

  it("finds the busiest 2s window", () => {
    // 10 moves 100ms apart, then a 5s pause, then 3 moves
    const log = [...evenly(Array(10).fill("R"), 100), ...[5900, 6000, 6100].map((t) => ({ m: "U", t }))];
    expect(peakTps(log)).toBe(10 / 2);
    expect(peakTps([])).toBe(0);
    expect(peakTps(evenly(["R", "R"], 2000))).toBe(1 / 2); // window is half-open
  });

  it("measures the most uniform 20-move run", () => {
    expect(minIntervalStdDev(evenly(Array(19).fill("R"), 100))).toBeNull();
    expect(minIntervalStdDev(evenly(Array(25).fill("R"), 100))).toBe(0);
    // 19 intervals alternating 140/60ms (10 and 9 of each): sd = 80·sqrt(p(1−p)), p = 10/19
    const jittery = Array.from({ length: 20 }, (_, i) => ({ m: "R", t: i * 100 + (i % 2) * 40 }));
    expect(minIntervalStdDev(jittery)).toBeCloseTo(80 * Math.sqrt((10 / 19) * (9 / 19)), 10);
  });
});
