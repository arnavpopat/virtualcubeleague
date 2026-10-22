import { describe, expect, it } from "vitest";
import { computeStats, rollingAverage, rollingMean, trimCount } from "@/lib/stats/averages";

/** Reference: sort, trim, mean, DNF rule; straight from the definition. */
function naiveAo(window: (number | null)[]): number | "DNF" {
  const t = trimCount(window.length);
  if (window.filter((x) => x === null).length > t) return "DNF";
  const s = window.map((x) => (x === null ? Infinity : x)).sort((a, b) => a - b).slice(t, window.length - t);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

describe("trimCount (WCA ~5%)", () => {
  it.each([[5, 1], [12, 1], [50, 3], [100, 5], [1000, 50]])("ao%i trims %i each side", (n, t) => {
    expect(trimCount(n)).toBe(t);
  });
});

describe("rollingAverage", () => {
  it("ao5: drop best and worst; one DNF counts as worst; two is a DNF", () => {
    const r = rollingAverage([10, 12, 11, 9, 15, null, 8, null], 5);
    expect(r.slice(0, 4)).toEqual([null, null, null, null]);
    expect(r[4]).toBe(11);            // 10 12 11 9 15 -> 10 11 12
    expect(r[5]).toBe((11 + 12 + 15) / 3); // 12 11 9 15 DNF -> 11 12 15
    expect(r[7]).toBe("DNF");         // 15 DNF 8 DNF 9? window 9,15,DNF,8,DNF -> 2 DNFs
  });

  it("matches the definition on random data for ao12, ao50, ao100 (sliding window is exact)", () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const times = Array.from({ length: 400 }, () => (rnd() < 0.04 ? null : Math.round(8000 + rnd() * 8000)));
    for (const n of [12, 50, 100]) {
      const r = rollingAverage(times, n);
      for (let i = n - 1; i < times.length; i += 37) {
        const want = naiveAo(times.slice(i - n + 1, i + 1));
        if (want === "DNF") expect(r[i]).toBe("DNF");
        else expect(r[i]).toBeCloseTo(want, 6);
      }
    }
  });

  it("ao100 is a DNF with 6 DNFs in the window, not with 5", () => {
    const five = [...Array(95).fill(10), ...Array(5).fill(null)];
    const six = [...Array(94).fill(10), ...Array(6).fill(null)];
    expect(rollingAverage(five, 100)[99]).toBe(10);
    expect(rollingAverage(six, 100)[99]).toBe("DNF");
  });
});

describe("rollingMean (moN)", () => {
  it("plain mean; any DNF is a DNF", () => {
    expect(rollingMean([3, 6, 9, null, 1, 2], 3)).toEqual([null, null, 6, "DNF", "DNF", "DNF"]);
    expect(rollingMean([3, 6, 9, 3], 3)[3]).toBe(6);
  });
});

describe("computeStats", () => {
  const times = [12000, 11000, null, 13000, 10000, 9500, 14000, 9000];
  const s = computeStats(times);

  it("summary numbers", () => {
    expect(s.count).toBe(8);
    expect(s.dnfs).toBe(1);
    expect(s.pbs.single).toEqual({ best: 9000, at: 7, current: 9000 });
    expect(s.worst).toBe(14000);
    expect(s.totalMs).toBe(78500);
    expect(s.mean).toBeCloseTo(78500 / 7, 6);
  });

  it("PBs: best and current per average (worked by hand)", () => {
    // mo3 windows: DNF, DNF, DNF, 10833.3, 11166.7, 10833.3 -> best 10833.3, first at index 5
    expect(s.pbs.mo3.best).toBeCloseTo(32500 / 3, 6);
    expect(s.pbs.mo3.at).toBe(5);
    // ao5 windows: 12000, 11333.3, 12333.3, 10833.3 (13 10 9.5 14 9 -> 13 10 9.5)
    expect(s.pbs.ao5.best).toBeCloseTo(32500 / 3, 6);
    expect(s.pbs.ao5.at).toBe(7);
    expect(s.pbs.ao5.current).toBeCloseTo(32500 / 3, 6);
    expect(s.pbs.ao12).toEqual({ best: null, at: null, current: null }); // not enough solves
  });

  it("PB history: every new best single, oldest first", () => {
    expect(s.history.filter((h) => h.kind === "single").map((h) => h.value)).toEqual([12000, 11000, 10000, 9500, 9000]);
  });

  it("all DNF: averages are DNF, single has no time", () => {
    const d = computeStats([null, null, null, null, null]);
    expect(d.pbs.single.best).toBe("DNF");
    expect(d.pbs.ao5.best).toBe("DNF");
    expect(d.mean).toBeNull();
  });

  it("10k solves with ao1000 stays fast", () => {
    const big = Array.from({ length: 10_000 }, (_, i) => 9000 + ((i * 7919) % 5000));
    const t0 = performance.now();
    const r = computeStats(big);
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(typeof r.pbs.ao1000.best).toBe("number");
  });
});
