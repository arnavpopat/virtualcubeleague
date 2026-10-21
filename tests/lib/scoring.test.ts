import { describe, expect, it } from "vitest";
import { type RoundResult, scoreMatch } from "@/lib/live/scoring";

const P = ["a", "b"];
const round = (n: number, winner: string | null, ta: number | null, tb: number | null): RoundResult => ({
  round_no: n,
  winner,
  results: [
    { user_id: "a", time_ms: ta, dnf: ta === null },
    { user_id: "b", time_ms: tb, dnf: tb === null },
  ],
});

describe("scoreMatch", () => {
  it("single: one round decides it; a drawn round is a drawn match", () => {
    expect(scoreMatch("single", P, [])).toMatchObject({ complete: false, winner: null });
    expect(scoreMatch("single", P, [round(1, "b", 12000, 11000)])).toMatchObject({ complete: true, winner: "b", wins: { a: 0, b: 1 } });
    expect(scoreMatch("single", P, [round(1, null, 10000, 10005)])).toMatchObject({ complete: true, winner: null });
  });

  it("bo3: first to two, otherwise decided after three", () => {
    expect(scoreMatch("bo3", P, [round(1, "a", 1, 2)])).toMatchObject({ complete: false, winner: null });
    expect(scoreMatch("bo3", P, [round(1, "a", 1, 2), round(2, "a", 1, 2)])).toMatchObject({ complete: true, winner: "a", wins: { a: 2, b: 0 } });
    expect(scoreMatch("bo3", P, [round(1, "a", 1, 2), round(2, "b", 2, 1), round(3, "b", 2, 1)])).toMatchObject({ complete: true, winner: "b" });
    // 1–1 with a drawn third round: draw
    expect(scoreMatch("bo3", P, [round(1, "a", 1, 2), round(2, "b", 2, 1), round(3, null, 5, 5)])).toMatchObject({ complete: true, winner: null });
  });

  it("ao5: WCA averages decide it (DNF counts as worst, two DNFs = DNF average)", () => {
    const rounds = [
      round(1, "a", 10000, 11000),
      round(2, "b", 13000, 9000),
      round(3, "a", 10000, 12000),
      round(4, "b", 30000, 10000),
    ];
    expect(scoreMatch("ao5", P, rounds)).toMatchObject({ complete: false, winner: null, averages: { a: null, b: null } });
    // a: 10,13,10,30,10 → drop 10 and 30 → 11.0 ; b: 11,9,12,10,DNF → drop 9 and DNF → 11.0 → tie
    const tie = scoreMatch("ao5", P, [...rounds, round(5, "a", 10000, null)]);
    expect(tie.averages).toEqual({ a: 11000, b: 11000 });
    expect(tie).toMatchObject({ complete: true, winner: null });
    // b slightly faster in round 5: b's average 10.666… beats a's 11.0, even though a won more rounds
    const bWins = scoreMatch("ao5", P, [...rounds, round(5, "a", 10000, 10000)]);
    expect(bWins.winner).toBe("b");
    expect(bWins.wins).toEqual({ a: 3, b: 2 });
    // two DNFs make an average DNF, which loses to any average
    const dnf = scoreMatch("ao5", P, [round(1, "b", null, 9000), round(2, "b", null, 9000), round(3, "a", 1, 9000), round(4, "a", 1, 9000), round(5, "a", 1, 9000)]);
    expect(dnf.averages?.a).toBe("DNF");
    expect(dnf.winner).toBe("b");
    // both DNF averages: no winner
    const both = scoreMatch("ao5", P, Array.from({ length: 5 }, (_, i) => round(i + 1, null, i < 2 ? null : 1, i < 2 ? null : 1)));
    expect(both.winner).toBeNull();
  });
});
