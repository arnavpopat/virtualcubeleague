// Phase 12 (premium): smart mode in drills, case history (tile sparklines, the chart in the case
// panel) and "seen in N of your real solves". A free player gets none of it (links to Premium
// instead); a premium player (premium set through billing_sync, as the Stripe webhook does) gets
// all of it. Throwaway players with seeded attempts and analyses; deleted afterwards.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { applyAll, fromFacelets, parseAlg } from "../../src/engine";
import { SETS, drillDone } from "../../src/lib/trainer/sets";
import { keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];

async function player(browser: Browser, tag: string): Promise<{ page: Page; id: string }> {
  const email = `e2e-trp-${tag}-${run}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  const id = data.user.id;
  users.push(id);
  await admin.from("profiles").update({ username: `tp${tag}_${run}`.slice(0, 20) }).eq("id", id);
  // Six attempts on OLL 27 (one failed), oldest first.
  const t0 = Date.now() - 60 * 60_000;
  const { error: ae } = await admin.from("trainer_attempts").insert([2400, 2200, 0, 2000, 1900, 1700].map((ms, i) => ({
    user_id: id, case_set: "oll", case_id: "OLL-27", time_ms: ms, moves: 8, success: ms > 0, created_at: new Date(t0 + i * 60_000).toISOString(),
  })));
  if (ae) throw ae;
  // Three real solves where OLL 27 came up (1.2s, 1.5s, 1.8s for the OLL).
  const { data: solves, error: se } = await admin.from("solves").insert([0, 1, 2].map((k) => ({
    user_id: id, scramble: "R U F", mode: "solo", dnf: false, time_ms: 12000 + k, qtm: 50, created_at: new Date(t0 + k * 1000).toISOString(),
  }))).select("id");
  if (se) throw se;
  const { error: xe } = await admin.from("solve_analysis").insert(solves!.map((s, k) => ({
    solve_id: s.id, user_id: id, method: "cfop", cross_face: 0, oll_case: "OLL-27", oll_ms: 1200 + k * 300, pll_case: "PLL-T", pll_ms: 2000,
  })));
  if (xe) throw xe;
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/trainer`);
  await page.waitForURL("**/trainer");
  return { page, id };
}

let free: Awaited<ReturnType<typeof player>>;
let premium: Awaited<ReturnType<typeof player>>;

test.beforeAll(async ({ browser }) => {
  free = await player(browser, "f");
  premium = await player(browser, "p");
  const { error } = await admin.rpc("billing_sync", {
    p_user: premium.id, p_customer: null, p_subscription: null, p_status: "active",
    p_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  if (error) throw error;
});

test.afterAll(async () => {
  for (const id of users) {
    await admin.from("solves").delete().eq("user_id", id); // analyses cascade; trainer rows go with the profile
    await admin.auth.admin.deleteUser(id);
  }
});

const openCase = async (page: Page, id: string) => {
  const open = page.getByTestId("case-panel");
  if (await open.count()) await open.getByRole("button", { name: "Close" }).click();
  const tile = page.locator(`[data-testid=case-grid] li[data-case="${id}"]`);
  await tile.getByRole("button", { name: SETS.oll.cases.find((c) => c.id === id)!.name, exact: true }).click();
  return page.getByTestId("case-panel");
};

test("free: current numbers only; history, real-solve counts and smart mode link to Premium", async () => {
  const { page } = free;
  await page.goto("/trainer/oll");
  const tile = page.locator('[data-testid=case-grid] li[data-case="OLL-27"]');
  await expect(tile).toContainText("6×");
  await expect(tile.getByTestId("sparkline")).toHaveCount(0);
  const panel = await openCase(page, "OLL-27");
  await expect(panel.getByTestId("case-history-locked")).toBeVisible();
  await expect(panel.getByTestId("case-history")).toHaveCount(0);

  await page.goto("/trainer/oll/drill?cases=OLL-1,OLL-27");
  await expect(page.getByTestId("smart-locked")).toHaveAttribute("href", "/premium");
  await expect(page.getByTestId("smart-toggle")).toHaveCount(0);
});

test("premium: sparkline, case history chart, seen in real solves", async () => {
  const { page } = premium;
  await page.goto("/trainer/oll");
  const tile = page.locator('[data-testid=case-grid] li[data-case="OLL-27"]');
  await expect(tile.getByTestId("sparkline")).toBeVisible();
  const panel = await openCase(page, "OLL-27");
  await expect(panel.getByTestId("case-seen")).toHaveText("Seen in 3 of your real solves, avg 1.50.");
  await expect(panel.getByTestId("trend-chart")).toBeVisible();
  await expect(panel.getByTestId("case-history-locked")).toHaveCount(0);

  const other = await openCase(page, "OLL-1");
  await expect(other.getByTestId("case-seen")).toHaveText("Not seen in your analyzed solves yet.");
});

test("premium: smart mode drills, saves the attempt, and never repeats the case just drilled", async () => {
  const { page, id } = premium;
  await page.goto("/trainer/oll/drill?cases=OLL-1,OLL-27");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.getByTestId("smart-toggle").click();
  await expect(page.getByTestId("drill")).toHaveAttribute("data-smart", "true");

  const drill = page.getByTestId("drill");
  for (let round = 0; round < 3; round++) {
    const shown = (await drill.getAttribute("data-case"))!;
    const s = fromFacelets((await page.evaluate(() => window.__vcl?.facelets()))!);
    const alg = SETS.oll.cases.find((c) => c.id === shown)!.algs[0];
    const U = (n: number) => Array.from({ length: n }, () => "U");
    let moves: string[] | null = null;
    for (let pre = 0; pre < 4 && !moves; pre++) for (let post = 0; post < 4 && !moves; post++) {
      const m = [...U(pre), ...parseAlg(alg), ...U(post)];
      if (drillDone("oll", applyAll(s, m))) moves = m;
    }
    for (const key of keysFor(moves!)) await page.keyboard.press(key, { delay: 10 });
    await expect(page.getByTestId("drill-result")).toHaveAttribute("data-success", "true");
    await page.keyboard.press("Space");
    await expect(drill).not.toHaveAttribute("data-case", shown); // two cases: smart mode alternates
  }
  await expect.poll(async () => (await admin.from("trainer_attempts").select("id", { count: "exact", head: true }).eq("user_id", id)).count).toBe(9);
});
