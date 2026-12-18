import { expect, test } from "@playwright/test";
import { inverseOf, keysFor } from "./helpers";

test("solo: scramble, solve by keyboard, timer stops itself", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  const phase = page.getByTestId("phase");
  await expect(phase).toHaveAttribute("data-phase", "idle");

  await page.keyboard.press("Space");
  await expect(phase).toHaveAttribute("data-phase", "inspecting");
  const scramble = (await page.getByTestId("scramble").textContent())?.trim() ?? "";
  expect(scramble.split(" ")).toHaveLength(25);

  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key);

  await expect(phase).toHaveAttribute("data-phase", "done");
  await expect(phase).toContainText("QTM");
  await expect(page.getByTestId("timer")).toHaveText(/^\d+\.\d\d$/);
  await expect(page.getByTestId("stats")).toContainText("solves1");
  expect(await page.evaluate(() => window.__vcl?.facelets())).toMatch(/^U{9}R{9}F{9}D{9}L{9}B{9}$/);

  // Locked after solving: more turns do nothing until the next scramble.
  await page.keyboard.press("KeyI");
  expect(await page.evaluate(() => window.__vcl?.facelets())).toMatch(/^U{9}R{9}F{9}D{9}L{9}B{9}$/);
});

test("solo: rotating during inspection doesn't start the timer, and the solve still verifies", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  const phase = page.getByTestId("phase");
  await page.keyboard.press("Space");
  const scramble = (await page.getByTestId("scramble").textContent())?.trim() ?? "";

  // x y' y x': look around and come back to the original orientation.
  for (const key of ["KeyT", "KeyA", "Semicolon", "KeyN"]) await page.keyboard.press(key);
  await expect(phase).toHaveAttribute("data-phase", "inspecting");
  await expect(page.getByTestId("timer")).toHaveText(/^1[45]$/); // still counting down

  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key);
  await expect(phase).toHaveAttribute("data-phase", "done");
  // "QTM" only appears when the page's verify() (same as the server's) accepted the log.
  await expect(phase).toContainText("QTM");
});

test("solo: the cube can be turned freely while idle, Esc resets", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.keyboard.press("KeyI"); // R
  expect(await page.evaluate(() => window.__vcl?.facelets())).not.toMatch(/^U{9}R{9}F{9}D{9}L{9}B{9}$/);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => window.__vcl?.facelets())).toMatch(/^U{9}R{9}F{9}D{9}L{9}B{9}$/);
});

test("solo: the DNF button gives up mid-solve, and Space starts the next one", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  const phase = page.getByTestId("phase");
  await expect(page.getByTestId("give-up")).toHaveCount(0); // only during a solve

  await page.keyboard.press("Space");
  await expect(phase).toHaveAttribute("data-phase", "inspecting");
  await expect(page.getByTestId("give-up")).toBeVisible();
  await page.keyboard.press("KeyJ"); // a turn starts the clock
  await expect(phase).toHaveAttribute("data-phase", "solving");

  await page.getByTestId("give-up").click();
  await expect(phase).toHaveAttribute("data-phase", "done");
  await expect(page.getByTestId("timer")).toHaveText("DNF");
  await expect(page.getByTestId("give-up")).toHaveCount(0);
  await expect(page.getByTestId("stats")).toContainText("solves1");

  await page.keyboard.press("Space"); // the button never took focus, so Space is a new scramble
  await expect(phase).toHaveAttribute("data-phase", "inspecting");
});
