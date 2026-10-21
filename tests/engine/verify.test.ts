import { describe, expect, it } from "vitest";
import { invertMove, parseAlg, verify, type LogEntry } from "@/engine";
import fixtures from "./fixtures.json";

const scramble = fixtures.scrambles[0].scramble;
const inverse = (alg: string) => parseAlg(alg).reverse().map(invertMove);

// Human-ish timing: `gap` ms per move plus deterministic jitter below 40% of the gap,
// so timestamps never go backwards and intervals are far from uniform.
const timed = (moves: string[], gap = 150): LogEntry[] =>
  moves.map((m, i) => ({ m, t: i === 0 ? 0 : i * gap + ((i * 37) % Math.floor(gap * 0.4)) }));

// Six sexy moves are the identity, so this is a valid ~55 QTM solution (no LOW_MOVE_COUNT).
const padded = [...parseAlg(Array(6).fill("R U R' U'").join(" ")), ...inverse(scramble)];

describe("verify", () => {
  it("accepts a real solution and computes time and metrics from the log", () => {
    const log = timed(padded);
    const r = verify(scramble, log);
    expect(r.ok).toBe(true);
    expect(r.reason).toBeUndefined();
    expect(r.time_ms).toBe(Math.round(log[log.length - 1].t));
    expect(r.qtm).toBeGreaterThanOrEqual(40);
    expect(r.tps).toBeCloseTo(r.qtm / (log[log.length - 1].t / 1000), 10);
    expect(r.flags).toEqual([]);
  });

  it.each(fixtures.scrambles)("flags the solver-length solution of scramble %#", ({ scramble: s }) => {
    const r = verify(s, timed(inverse(s)));
    expect(r.ok).toBe(true);
    expect(r.flags).toContain("LOW_MOVE_COUNT");
  });

  it("flags machine-uniform timing and very high TPS", () => {
    const uniform = padded.map((m, i) => ({ m, t: i * 150 }));
    expect(verify(scramble, uniform).flags).toEqual(["UNIFORM_TIMING"]);
    const fast = timed(padded, 40);
    expect(verify(scramble, fast).flags).toContain("HIGH_TPS");
  });

  it("stops at the first solved state and ignores later moves", () => {
    const log = timed([...padded, "R", "R'"]);
    const r = verify(scramble, log);
    expect(r.ok).toBe(true);
    expect(r.time_ms).toBe(Math.round(log[padded.length - 1].t));
  });

  it("accepts non-canonical move tokens in the log", () => {
    const log = timed(padded.map((m) => (m === "R" ? "R" : m === "U2" ? "U2'" : m)));
    expect(verify(scramble, log).ok).toBe(true);
  });

  it.each<[string, unknown, string, string[]]>([
    ["empty log", [], "empty log", ["EMPTY_LOG"]],
    ["not an array", null, "empty log", ["EMPTY_LOG"]],
    ["first move not at 0", [{ m: "R", t: 5 }], "first move must be at t=0", []],
    ["negative later time", [{ m: "R", t: 0 }, { m: "U", t: -1 }], "timestamps go backwards at move 1", ["NON_MONOTONIC"]],
    ["backwards time", [{ m: "R", t: 0 }, { m: "U", t: 50 }, { m: "F", t: 40 }], "timestamps go backwards at move 2", ["NON_MONOTONIC"]],
    ["NaN time", [{ m: "R", t: NaN }], "bad timestamp at move 0", []],
    ["string time", [{ m: "R", t: "0" }], "bad timestamp at move 0", []],
    ["null entry", [null], "bad timestamp at move 0", []],
    ["invalid move", [{ m: "R", t: 0 }, { m: "Q", t: 10 }], "invalid move at 1", []],
    ["unsolved", [{ m: "R", t: 0 }], "not solved", []],
  ])("rejects %s", (_name, log, reason, flags) => {
    const r = verify(scramble, log as LogEntry[]);
    expect(r).toMatchObject({ ok: false, reason, flags, time_ms: 0, qtm: 0 });
  });

  it("rejects an invalid scramble", () => {
    expect(verify("R Q", [{ m: "R", t: 0 }]).reason).toBe("invalid scramble");
  });

  it("rejects logs longer than maxMoves", () => {
    const log = timed(padded);
    expect(verify(scramble, log, { maxMoves: 10 }).reason).toBe("more than 10 moves");
    expect(verify(scramble, timed(Array(1001).fill("R"))).reason).toBe("more than 1000 moves");
  });
});
