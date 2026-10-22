import { describe, expect, it } from "vitest";
import { versusGhost } from "@/lib/ranked/ghost";

describe("versusGhost", () => {
  it("faster wins, slower loses, by the margin", () => {
    expect(versusGhost({ dnf: false, time_ms: 9000 }, 10210)).toEqual({ result: "win", marginMs: 1210 });
    expect(versusGhost({ dnf: false, time_ms: 11000 }, 10470)).toEqual({ result: "loss", marginMs: 530 });
  });
  it("within 10 ms is a draw (same rule as SQL)", () => {
    expect(versusGhost({ dnf: false, time_ms: 10005 }, 10000).result).toBe("draw");
    expect(versusGhost({ dnf: false, time_ms: 10011 }, 10000).result).toBe("loss");
  });
  it("a DNF loses", () => {
    expect(versusGhost({ dnf: true, time_ms: null }, 10000)).toEqual({ result: "loss", marginMs: null });
  });
});
