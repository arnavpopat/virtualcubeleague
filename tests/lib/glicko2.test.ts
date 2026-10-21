import { describe, expect, it } from "vitest";
import { update, updateOneGame } from "@/lib/glicko2";

describe("Glicko-2 reference", () => {
  it("reproduces Glickman's worked example (paper § 'Example calculation')", () => {
    const out = update({ r: 1500, rd: 200, sigma: 0.06 }, [
      { r: 1400, rd: 30, s: 1 },
      { r: 1550, rd: 100, s: 0 },
      { r: 1700, rd: 300, s: 0 },
    ]);
    // The paper rounds intermediates (μ' = −0.2069 → 1464.06); full precision gives 1464.0507.
    expect(out.r).toBeCloseTo(1464.06, 1);
    expect(out.rd).toBeCloseTo(151.52, 2);
    expect(out.sigma).toBeCloseTo(0.059996, 6); // paper prints the truncated 0.05999
  });

  // docs/RATING.md "Verified values", also asserted against the SQL in tests/db.
  it.each([
    [{ r: 1500, rd: 50 }, { r: 1500, rd: 50 }, 1507.26, 50.54],
    [{ r: 1500, rd: 350 }, { r: 1500, rd: 350 }, 1662.31, 290.32],
    [{ r: 1500, rd: 50 }, { r: 1700, rd: 50 }, 1511.06, 50.68],
  ])("single game %o beats %o → %f / %f (same as SQL)", (me, opp, r, rd) => {
    const out = updateOneGame({ ...me, sigma: 0.06 }, opp, 1);
    expect(out.r).toBeCloseTo(r, 2);
    expect(out.rd).toBeCloseTo(rd, 2);
  });

  it("is symmetric: a win for A mirrors a loss for B at equal ratings", () => {
    const a = updateOneGame({ r: 1600, rd: 120, sigma: 0.06 }, { r: 1600, rd: 120 }, 1);
    const b = updateOneGame({ r: 1600, rd: 120, sigma: 0.06 }, { r: 1600, rd: 120 }, 0);
    expect(a.r - 1600).toBeCloseTo(1600 - b.r, 8);
    expect(a.rd).toBeCloseTo(b.rd, 8);
  });

  it("a draw between equals changes nothing but RD", () => {
    const out = updateOneGame({ r: 1500, rd: 200, sigma: 0.06 }, { r: 1500, rd: 200 }, 0.5);
    expect(out.r).toBeCloseTo(1500, 8);
    expect(out.rd).toBeLessThan(200);
  });

  it("clamps RD to [30, 350] and handles an empty period", () => {
    // Tiny volatility lets RD fall below the floor, so the clamp applies.
    expect(update({ r: 1500, rd: 30, sigma: 0.001 }, [{ r: 1500, rd: 30, s: 1 }]).rd).toBeLessThan(30);
    expect(updateOneGame({ r: 1500, rd: 30, sigma: 0.001 }, { r: 1500, rd: 30 }, 1).rd).toBe(30);
    expect(update({ r: 1500, rd: 100, sigma: 0.06 }, []).rd).toBeGreaterThan(100);
  });
});
