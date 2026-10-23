// Phase 12: trainer. Case grids, drills (the test reads the drill state and works out the AUFs
// with the engine, then types the solution), giving up, learning status, own algorithms, and the
// cross trainer against the optimal cross. Throwaway player, deleted afterwards.
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { applyAll, fromFacelets, parseAlg } from "../../src/engine";
import { optimalCross } from "../../src/engine/crossSolver";
import { type CaseSetId, drillDone } from "../../src/lib/trainer/sets";
import { keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
let userId = "";
let page: Page;

const U = (n: number) => Array.from({ length: n }, () => "U");
const state = async () => fromFacelets((await page.evaluate(() => window.__vcl?.facelets()))!);

/** The AUFs around `alg` that finish the drill shown now. */
async function solution(set: CaseSetId, alg: string): Promise<string[]> {
  const s = await state();
  for (let pre = 0; pre < 4; pre++) for (let post = 0; post < 4; post++) {
    const moves = [...U(pre), ...parseAlg(alg), ...U(post)];
    if (drillDone(set, applyAll(s, moves))) return moves;
  }
  throw new Error(`no AUF makes ${alg} solve this drill`);
}

async function type(moves: string[]) {
  for (const key of keysFor(moves)) await page.keyboard.press(key, { delay: 10 });
}

test.beforeAll(async ({ browser }) => {
  const email = `e2e-trainer-${run}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  await admin.from("profiles").update({ username: `tr_${run}`.slice(0, 20) }).eq("id", userId);
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/trainer`);
  await page.waitForURL("**/trainer");
});

test.afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId); // trainer rows cascade with the profile
});

test("sets and case grids: 41 F2L, 57 OLL, 21 PLL with diagrams", async () => {
  for (const set of ["cross", "f2l", "oll", "pll"]) await expect(page.getByTestId(`trainer-set-${set}`)).toBeVisible();
  for (const [set, n] of [["f2l", 41], ["oll", 57], ["pll", 21]] as const) {
    await page.goto(`/trainer/${set}`);
    await expect(page.getByTestId("case-grid").locator("li")).toHaveCount(n);
    await expect(page.getByTestId("case-grid").locator("li svg").first()).toBeVisible();
  }
});

test("pick cases one by one, select all, clear; the drill uses exactly the picks", async () => {
  await page.goto("/trainer/oll");
  const tile = (id: string) => page.locator(`li[data-case="${id}"]`);
  await tile("OLL-27").getByTestId("pick").check();
  await tile("OLL-21").getByTestId("pick").check();
  await expect(page.getByTestId("selected-count")).toHaveText("2 selected");
  await expect(page.getByTestId("pick-bar").getByRole("link")).toHaveAttribute("href", "/trainer/oll/drill?cases=OLL-21,OLL-27");
  await expect(page.getByTestId("drill-start")).toHaveText("Drill 2 selected");
  await expect(page.getByTestId("drill-start")).toHaveAttribute("href", "/trainer/oll/drill?cases=OLL-21,OLL-27");
  await page.getByTestId("select-all").click();
  await expect(page.getByTestId("drill-start")).toHaveText("Drill 57 selected");
  await page.getByTestId("select-clear").click();
  await expect(page.getByTestId("drill-start")).toHaveText("Drill all 57 cases");
  await tile("OLL-26").getByTestId("pick").check();
  await page.getByTestId("drill-start").click();
  await page.waitForURL("**/trainer/oll/drill?cases=OLL-26");
  await expect(page.getByTestId("drill")).toHaveAttribute("data-case", "OLL-26");
});

test("OLL drill: solve the shown case; the attempt is saved; Esc restarts the case, recording nothing", async () => {
  await page.goto("/trainer/oll/drill?cases=OLL-27");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await expect(page.getByTestId("drill")).toHaveAttribute("data-case", "OLL-27");
  await page.getByRole("button", { name: "Auto-advance" }).click(); // off: stay on the result
  await type(await solution("oll", "R U R' U R U2 R'"));
  await expect(page.getByTestId("drill-result")).toHaveAttribute("data-success", "true");
  await expect(page.getByTestId("drill-alg")).toHaveText("R U R' U R U2 R'");
  await expect.poll(async () => (await admin.from("trainer_attempts").select("case_id, success, moves").eq("user_id", userId)).data)
    .toEqual([{ case_id: "OLL-27", success: true, moves: expect.any(Number) }]);

  // Esc after a result: the same case again, exactly as it started.
  await page.getByTestId("drill-next").click();
  await expect(page.getByTestId("drill")).not.toHaveAttribute("data-state", "done");
  const start = await page.evaluate(() => window.__vcl?.facelets());
  await type(["R", "U", "F'"]);
  await expect(page.getByTestId("drill")).toHaveAttribute("data-state", "solving");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__vcl?.facelets())).toBe(start);
  await expect(page.getByTestId("drill")).not.toHaveAttribute("data-state", "solving");
  await type(await solution("oll", "R U R' U R U2 R'"));
  await expect(page.getByTestId("drill-result")).toHaveAttribute("data-success", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("drill-result")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__vcl?.facelets())).toBe(start);
  // Two solves recorded; the restart wasn't.
  await expect.poll(async () => (await admin.from("trainer_attempts").select("success").eq("user_id", userId)).data)
    .toEqual([{ success: true }, { success: true }]);
});

test("PLL drill: finishing means a solved cube (AUF included)", async () => {
  await page.goto("/trainer/pll/drill?cases=PLL-T");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await type(await solution("pll", "R U R' U' R' F R2 U' R' U' R U R' F'"));
  await expect(page.getByTestId("drill-result")).toHaveAttribute("data-success", "true");
});

test("learning status and your own algorithm (checked by the server)", async () => {
  await page.goto("/trainer/oll");
  const tile = page.locator('li[data-case="OLL-27"]');
  await tile.getByLabel("OLL 27 status").selectOption("learned");
  await expect.poll(async () => (await admin.from("trainer_case_prefs").select("status").eq("user_id", userId).eq("case_id", "OLL-27")).data?.[0]?.status).toBe("learned");

  await tile.getByRole("button", { name: "OLL 27", exact: true }).click();
  const panel = page.getByTestId("case-panel");
  await panel.getByTestId("own-alg").fill("R U2 R' U' R U' R'"); // Antisune: wrong case
  await panel.getByTestId("own-alg-save").click();
  await expect(panel.getByTestId("own-alg-msg")).toHaveText("That algorithm doesn't solve this case.", { timeout: 30_000 }); // first call compiles the route in dev
  await panel.getByTestId("own-alg").fill("U2 R U R' U R U2 R'");
  await panel.getByTestId("own-alg-save").click();
  await expect(panel.getByTestId("own-alg-msg")).toContainText("Saved", { timeout: 30_000 });

  await page.goto("/trainer");
  await expect(page.getByTestId("learned-oll")).toHaveText("1 of 57 learned", { timeout: 30_000 });
  await page.goto("/trainer/oll/drill?cases=OLL-27");
  await page.getByRole("button", { name: "Show alg" }).click();
  await expect(page.getByTestId("drill-alg")).toHaveText("U2 R U R' U R U2 R'", { timeout: 30_000 });
});

test("cross trainer: solve the white cross; moves vs the optimal cross", async () => {
  await page.goto("/trainer/cross");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await expect(page.getByTestId("scramble")).not.toHaveText("");
  const first = await page.getByTestId("scramble").textContent();
  await page.getByRole("button", { name: "15s inspection" }).click(); // off: the timer starts on the first turn
  await expect(page.getByTestId("scramble")).not.toHaveText(first!); // toggling deals a new scramble
  const start = await page.evaluate(() => window.__vcl?.facelets());
  await type(["R", "D"]);
  await page.keyboard.press("Escape"); // same scramble back
  await expect.poll(() => page.evaluate(() => window.__vcl?.facelets())).toBe(start);
  const opt = optimalCross(await state(), 0);
  await type(opt.solution);
  await expect(page.getByTestId("cross-result")).toBeVisible();
  await expect(page.getByTestId("cross-moves")).toHaveText(String(opt.length));
  await expect(page.getByTestId("cross-optimal")).toHaveText(String(opt.length));
  await expect.poll(async () => (await admin.from("trainer_attempts").select("optimal").eq("user_id", userId).eq("case_set", "cross")).data?.[0]?.optimal).toBe(opt.length);
  // Session averages: time as well as moves.
  await expect(page.getByTestId("cross-session-count")).toHaveText("1");
  await expect(page.getByTestId("cross-session-mean")).toHaveText(/^\d+\.\d\d$/);
  await expect(page.getByTestId("cross-session-moves")).toHaveText(`${opt.length}.0`);
  await expect(page.getByTestId("cross-session-optimal")).toHaveText(`${opt.length}.0`);
  await expect(page.getByTestId("cross-session-ao5")).toHaveText("–"); // not enough yet
});
