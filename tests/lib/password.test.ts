import { describe, expect, it } from "vitest";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";

describe("passwordProblem", () => {
  it("needs the minimum length and a matching confirmation", () => {
    expect(passwordProblem("short", "short")).toMatch(String(MIN_PASSWORD));
    expect(passwordProblem("long-enough-1", "long-enough-2")).toBe("Passwords don't match.");
    expect(passwordProblem("long-enough-1", "long-enough-1")).toBeNull();
  });
});
