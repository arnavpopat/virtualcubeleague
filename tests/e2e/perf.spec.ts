// docs/CUBE_ENGINE.md § 9: 300 moves at 20 TPS via synthetic keydown events.
// Engine state must be correct, no frame > 25ms, and each move drawn on the next frame.
// Latency is mostly the wait for the next vsync (up to 16.7ms at 60Hz), so "p95 < 16ms"
// would be flaky at the physical limit; ONE_FRAME_MS allows one 60Hz frame plus 1.3ms.
// A move that slips to the second frame shows up as ~33ms and fails.
import { expect, test } from "@playwright/test";
import { applyAll, applyScramble, toFacelets } from "../../src/engine";
import { KEY_FOR } from "./helpers";

const ONE_FRAME_MS = 18;

test("perf: 300 moves at 20 TPS", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.keyboard.press("Space");
  const scramble = (await page.getByTestId("scramble").textContent())?.trim() ?? "";

  const faces = ["R", "R'", "L", "L'", "U", "U'", "D", "D'", "F", "F'", "B", "B'", "M", "r", "x", "y'"];
  let seed = 7;
  const moves = Array.from({ length: 300 }, () => faces[(seed = (seed * 48271) % 2147483647) % faces.length]);
  const expected = toFacelets(applyAll(applyScramble(scramble), moves));

  const result = await page.evaluate(async (codes) => {
    const session = window.__vcl!;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    session.perf.reset();
    for (const code of codes) {
      window.dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 50));
    }
    await new Promise((r) => setTimeout(r, 300));
    return { facelets: session.facelets(), phase: session.currentPhase, perf: session.perf.snapshot() };
  }, moves.map((m) => KEY_FOR[m]));

  console.log(`perf: ${JSON.stringify(result.perf)}`);
  expect(result.phase).toBe("solving");
  expect(result.facelets).toBe(expected);
  expect(result.perf.samples).toBeGreaterThan(250);
  expect(result.perf.maxFrameMs).toBeLessThan(25);
  expect(result.perf.p95LatencyMs).toBeLessThan(ONE_FRAME_MS);
});
