// docs/CUBE_ENGINE.md § 9: 1M applyInPlace calls < 200ms in Node.
// Skipped under coverage (instrumentation slows the hot loop); `pnpm test` runs it.
import { describe, expect, it } from "vitest";
import { ALL_MOVES, applyInPlace, solved } from "@/engine";

describe("engine hot path", () => {
  it.skipIf(process.env.VITEST_COVERAGE === "1")("1M applyInPlace calls in under 200ms", () => {
    const s = solved();
    const scratch = new Uint8Array(54);
    const moves = ALL_MOVES.filter((m) => !/^[xyz]/.test(m));
    for (let i = 0; i < 50_000; i++) applyInPlace(s, moves[i % moves.length], scratch); // warm up
    // Best of 5: measures the engine, not whatever else the machine is doing (a busy
    // machine once pushed a single run to 550ms).
    let best = Infinity;
    for (let run = 0; run < 5; run++) {
      const t0 = performance.now();
      for (let i = 0; i < 1_000_000; i++) applyInPlace(s, moves[i % moves.length], scratch);
      best = Math.min(best, performance.now() - t0);
    }
    expect(best).toBeLessThan(200);
  });
});
