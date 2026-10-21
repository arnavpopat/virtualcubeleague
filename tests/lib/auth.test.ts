import { describe, expect, it } from "vitest";
import { effectiveRd, isProvisional } from "@/lib/rating";
import { safeNext } from "@/lib/redirect";
import { SOLO_TOKEN_MAX_AGE_MS, signScramble, verifyScrambleToken } from "@/lib/solo/token";
import { USERNAME_RE } from "@/lib/username";

describe("safeNext", () => {
  it.each([
    ["/solo", "/solo"],
    ["/u/alice?x=1", "/u/alice?x=1"],
    ["//evil.com", "/solo"],
    ["/\\evil.com", "/solo"],
    ["https://evil.com", "/solo"],
    ["solo", "/solo"],
    [null, "/solo"],
    ["", "/solo"],
  ])("%s → %s", (input, out) => {
    expect(safeNext(input)).toBe(out);
  });
});

describe("solo scramble tokens", () => {
  const secret = "test-secret";
  const now = 1_700_000_000_000;
  const token = signScramble(secret, "user-a", "R U F", now);

  it("verifies for the same user and scramble", () => {
    expect(verifyScrambleToken(secret, "user-a", "R U F", token, now + 5000)).toBe(now);
  });
  it("rejects another user, another scramble, another secret", () => {
    expect(verifyScrambleToken(secret, "user-b", "R U F", token, now)).toBeNull();
    expect(verifyScrambleToken(secret, "user-a", "R U F'", token, now)).toBeNull();
    expect(verifyScrambleToken("other", "user-a", "R U F", token, now)).toBeNull();
  });
  it("rejects expired, future-dated and malformed tokens", () => {
    expect(verifyScrambleToken(secret, "user-a", "R U F", token, now + SOLO_TOKEN_MAX_AGE_MS + 1)).toBeNull();
    expect(verifyScrambleToken(secret, "user-a", "R U F", token, now - 1)).toBeNull();
    for (const bad of ["", "abc", "123", `${now}.`, `${now}.!!!`, `x.${token.split(".")[1]}`]) {
      expect(verifyScrambleToken(secret, "user-a", "R U F", bad, now)).toBeNull();
    }
  });
});

describe("username rule (mirrors the DB check)", () => {
  it.each(["abc", "Alice_99", "a".repeat(20)])("accepts %s", (u) => expect(USERNAME_RE.test(u)).toBe(true));
  it.each(["ab", "a".repeat(21), "has space", "dash-name", "émile", "x;drop"])("rejects %s", (u) =>
    expect(USERNAME_RE.test(u)).toBe(false));
});

describe("effective RD (mirrors effective_rd in SQL)", () => {
  const day = 86_400_000;
  it("grows with idle time and caps at 350", () => {
    const t0 = new Date(0).toISOString();
    expect(effectiveRd(50, null)).toBe(50);
    expect(effectiveRd(50, t0, 0)).toBe(50);
    expect(effectiveRd(50, t0, 10 * day)).toBeCloseTo(Math.sqrt(50 * 50 + 34.6 * 34.6 * 10), 6);
    expect(effectiveRd(50, t0, 1000 * day)).toBe(350);
  });
  it("provisional at RD ≥ 110", () => {
    const now = Date.now();
    expect(isProvisional(100, new Date(now).toISOString(), now)).toBe(false);
    expect(isProvisional(100, new Date(now - 30 * day).toISOString(), now)).toBe(true);
    expect(isProvisional(350, null)).toBe(true);
  });
});
