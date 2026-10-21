// Engine vs. independent references: cubing.js scrambles, cubejs facelets.
// Regenerate with: node scripts/gen-engine-fixtures.mjs
import { describe, expect, it } from "vitest";
import { applyAll, applyScramble, parseAlg, solved, toFacelets } from "@/engine";
import fixtures from "./fixtures.json";

describe("fixtures", () => {
  it.each(fixtures.scrambles)("random-state scramble %#", ({ scramble, facelets }) => {
    expect(toFacelets(applyScramble(scramble))).toBe(facelets);
  });

  it.each(fixtures.algs)("$alg", ({ alg, facelets }) => {
    expect(toFacelets(applyAll(solved(), parseAlg(alg)))).toBe(facelets);
  });
});
