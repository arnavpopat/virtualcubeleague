import { describe, expect, it } from "vitest";
import {
  compShareText, isOutlier, nextDailyAt, ordinal, scrambleShareText, square, topPercent, wcaAo5, wcaList,
} from "@/lib/daily/results";

describe("wcaAo5", () => {
  it("drops best and worst; one DNF counts as the worst", () => {
    expect(wcaAo5([10000, 12000, 11000, 9000, 15000])).toBe(11000);
    expect(wcaAo5([null, 10000, 12000, 11000, 9000])).toBe(11000);
  });
  it("2+ DNFs is a DNF average; fewer than 5 attempts has none", () => {
    expect(wcaAo5([null, null, 1, 2, 3])).toBe("DNF");
    expect(wcaAo5([1, 2, 3])).toBeNull();
  });
  it("rounds like SQL round(avg)", () => {
    expect(wcaAo5([1000, 1001, 1001, 1002, 5000])).toBe(1001);
  });
});

describe("wcaList", () => {
  it("puts the best and worst in parentheses", () => {
    expect(wcaList([10210, 13020, 11400, 9870, 12110]).map((x) => x.text)).toEqual(["10.21", "(13.02)", "11.40", "(9.87)", "12.11"]);
    expect(wcaList([null, 10000, 12000, 11000, 9000]).map((x) => x.text)).toEqual(["(DNF)", "10.00", "12.00", "11.00", "(9.00)"]);
  });
  it("drops two even when all times are equal", () => {
    expect(wcaList([5000, 5000, 5000, 5000, 5000]).filter((x) => x.dropped)).toHaveLength(2);
  });
});

describe("share text", () => {
  it("Daily Scramble", () => {
    expect(scrambleShareText({ number: 142, timeMs: 11840, qtm: 64, tps: 5.41, rank: 57, total: 312 })).toBe(
      "VCL Daily Scramble #142\n⏱ 11.84 · 64 moves · 5.4 TPS\n🏆 Top 19% (57th of 312)\nvirtualcubeleague.com/daily",
    );
  });
  it("Daily Comp, squares against the player's ao12", () => {
    const t = compShareText({ number: 142, times: [10210, 13020, 11400, 9870, 12110], ao12: 11500, rank: 7, total: 312 });
    expect(t.split("\n")).toEqual([
      "VCL Daily Comp #142 · Ao5 11.24",
      "🟩 10.21  🟧 (13.02)  🟩 11.40  🟩 (9.87)  🟨 12.11",
      "#7 of 312 · Top 3%",
      "virtualcubeleague.com/daily",
    ]);
  });
  it("squares: DNF, no history", () => {
    expect(square(null, 10000)).toBe("🟥");
    expect(square(9000, null)).toBe("⬜");
  });
  it("top percent never rounds a placing up", () => {
    expect(topPercent(1, 1)).toBe(100);
    expect(topPercent(1, 1000)).toBe(1);
    expect(topPercent(7, 312)).toBe(3);
  });
  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 57, 101, 111].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "57th", "101st", "111th"]);
  });
});

describe("isOutlier", () => {
  it("more than 15% better than the previous best Daily Comp average", () => {
    expect(isOutlier(8400, 10000)).toBe(true);
    expect(isOutlier(8600, 10000)).toBe(false);
    expect(isOutlier(5000, null)).toBe(false); // no history: no flag
    expect(isOutlier("DNF", 10000)).toBe(false);
  });
});

describe("nextDailyAt", () => {
  it("is the next 00:00 UTC", () => {
    expect(new Date(nextDailyAt(Date.parse("2026-10-22T23:59:00Z"))).toISOString()).toBe("2026-10-23T00:00:00.000Z");
    expect(new Date(nextDailyAt(Date.parse("2026-10-22T00:00:00Z"))).toISOString()).toBe("2026-10-23T00:00:00.000Z");
  });
});
