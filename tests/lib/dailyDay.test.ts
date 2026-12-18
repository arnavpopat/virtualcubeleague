import { describe, expect, it } from "vitest";
import { dailyDay, nextDailyAt } from "@/lib/daily/day";

const iso = (t: number) => new Date(t).toISOString();

describe("dailyDay", () => {
  it("is the California date, not the UTC one", () => {
    expect(dailyDay(Date.parse("2026-12-18T00:10:00Z"))).toBe("2026-12-17"); // 4:10pm PST on the 17th
    expect(dailyDay(Date.parse("2026-12-18T07:59:59Z"))).toBe("2026-12-17");
    expect(dailyDay(Date.parse("2026-12-18T08:00:00Z"))).toBe("2026-12-18"); // midnight PST
    expect(dailyDay(Date.parse("2026-07-04T07:00:00Z"))).toBe("2026-07-04"); // midnight PDT
  });
});

describe("nextDailyAt", () => {
  it("is the next midnight California time, in winter (PST) and summer (PDT)", () => {
    expect(iso(nextDailyAt(Date.parse("2026-12-18T00:10:00Z")))).toBe("2026-12-18T08:00:00.000Z");
    expect(iso(nextDailyAt(Date.parse("2026-12-18T08:00:00Z")))).toBe("2026-12-19T08:00:00.000Z");
    expect(iso(nextDailyAt(Date.parse("2026-07-04T06:59:00Z")))).toBe("2026-07-04T07:00:00.000Z");
  });
  it("handles the DST switches (23- and 25-hour days)", () => {
    // 2026-03-08 springs forward: midnight on the 9th is PDT.
    expect(iso(nextDailyAt(Date.parse("2026-03-08T09:00:00Z")))).toBe("2026-03-09T07:00:00.000Z");
    // 2026-11-01 falls back: midnight on the 2nd is PST.
    expect(iso(nextDailyAt(Date.parse("2026-11-01T08:00:00Z")))).toBe("2026-11-02T08:00:00.000Z");
    // The day before the spring switch: midnight on the 8th is still PST.
    expect(iso(nextDailyAt(Date.parse("2026-03-07T20:00:00Z")))).toBe("2026-03-08T08:00:00.000Z");
  });
});
