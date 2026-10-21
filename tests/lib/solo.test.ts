import { describe, expect, it } from "vitest";
import { parseAlg } from "@/engine";
import { formatTime } from "@/lib/format";
import { DEFAULT_SETTINGS, parseSettings } from "@/lib/settings";
import { randomMoveScramble } from "@/lib/solo/scramble";
import { averageOf, best } from "@/lib/solo/stats";

describe("averageOf (WCA)", () => {
  it("drops best and worst", () => {
    expect(averageOf([10, 12, 11, 30, 9], 5)).toBeCloseTo((10 + 12 + 11) / 3);
  });
  it("uses only the last n", () => {
    expect(averageOf([99, 99, 10, 12, 11, 30, 9], 5)).toBeCloseTo(11);
  });
  it("one DNF counts as worst, two make the average DNF", () => {
    expect(averageOf([10, null, 11, 12, 9], 5)).toBeCloseTo(11);
    expect(averageOf([10, null, 11, null, 9], 5)).toBe("DNF");
  });
  it("needs n solves", () => {
    expect(averageOf([10, 11], 5)).toBeNull();
  });
  it("ao12 drops one each side", () => {
    expect(averageOf([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 100], 12)).toBeCloseTo(6.5);
  });
});

describe("best", () => {
  it("ignores DNFs", () => {
    expect(best([null, 12, 9, null])).toBe(9);
    expect(best([null])).toBeNull();
  });
});

describe("randomMoveScramble", () => {
  it("is valid notation with no repeated face or same-axis triple", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 200; n++) {
      const moves = parseAlg(randomMoveScramble(25, rand));
      expect(moves).toHaveLength(25);
      const faces = moves.map((m) => m[0]);
      const axis = (f: string) => "UDRLFB".indexOf(f) >> 1;
      for (let i = 1; i < faces.length; i++) {
        expect(faces[i]).not.toBe(faces[i - 1]);
        if (i > 1) expect(axis(faces[i]) === axis(faces[i - 1]) && axis(faces[i]) === axis(faces[i - 2])).toBe(false);
      }
    }
  });
});

describe("parseSettings", () => {
  it("defaults for missing or junk input", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ colors: ["red"], animationMs: "fast", keymap: [1] })).toEqual(DEFAULT_SETTINGS);
  });
  it("clamps animation and validates keymap and colors", () => {
    const colors = ["#000000", "#111111", "#222222", "#333333", "#444444", "#555555"];
    const s = parseSettings({ animationMs: 999, colors, keymap: { KeyI: "Rw", KeyK: "bogus" } });
    expect(s.animationMs).toBe(300);
    expect(s.colors).toEqual(colors);
    expect(s.keymap).toEqual({ KeyI: "r" });
  });
});

describe("formatTime", () => {
  it("formats seconds and minutes", () => {
    expect(formatTime(9876)).toBe("9.88");
    expect(formatTime(62_500)).toBe("1:02.50");
  });
});
