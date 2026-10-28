// Phase 11 (premium): the CFOP breakdown and Move log on /stats/solve/[id], and the stage splits on
// /stats. A free player sees locked cards and no analysis values; a premium player (premium set
// through billing_sync, as the Stripe webhook does) sees the breakdown, seeks the replay from the
// Move log, and copies the reconstruction. Throwaway players with seeded solves; deleted afterwards.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { type LogEntry, countQtm, invertMove, parseAlg } from "../../src/engine";
import { analyze } from "../../src/engine/analysis";
import { analysisRow } from "../../src/lib/analysis/row";
import { reconstruction } from "../../src/lib/analysis/moveLog";
import { formatTime } from "../../src/lib/format";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];

// A scripted CFOP solve: cross, four pairs, Sune (OLL 27), T perm. 150 ms per move,
// with a recognition pause before each stage.
const SEGS = ["F R D L", "U R U' R'", "U' L' U L", "U L U' L'", "U' R' U R", "R U R' U R U2 R'", "R U R' U' R' F R2 U' R' U' R U R' F'"].map(parseAlg);
const PAUSES = [0, 400, 500, 600, 700, 800, 900];
const SCRAMBLE = SEGS.flat().reverse().map(invertMove).join(" ");
const LOG: LogEntry[] = (() => {
  const log: LogEntry[] = [];
  let t = 0;
  SEGS.forEach((seg, k) => {
    t += PAUSES[k];
    for (const m of seg) {
      log.push({ m, t });
      t += 150;
    }
  });
  return log;
})();
const TIME = LOG[LOG.length - 1].t;
const QTM = countQtm(LOG);

async function player(browser: Browser, tag: string, solves: number): Promise<{ page: Page; id: string; solveId: string }> {
  const email = `e2e-anl-${tag}-${run}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  const id = data.user.id;
  users.push(id);
  await admin.from("profiles").update({ username: `an${tag}_${run}`.slice(0, 20) }).eq("id", id);
  const t0 = Date.now() - solves * 60_000;
  const { data: rows, error: se } = await admin.from("solves").insert(Array.from({ length: solves }, (_, i) => ({
    user_id: id, scramble: SCRAMBLE, mode: "solo", dnf: false, time_ms: TIME, qtm: QTM, htm: QTM, tps: QTM / (TIME / 1000),
    inspection_ms: 4200, moves: LOG, created_at: new Date(t0 + i * 60_000).toISOString(),
  }))).select("id, created_at");
  if (se) throw se;
  rows!.sort((x, y) => x.created_at.localeCompare(y.created_at));
  const { error: ae } = await admin.from("solve_analysis").insert(rows!.map((r) => analysisRow(r.id, id, SCRAMBLE, LOG)));
  if (ae) throw ae;
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const context = await browser.newContext();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/stats`);
  await page.waitForURL("**/stats");
  return { page, id, solveId: rows![rows!.length - 1].id };
}

let free: Awaited<ReturnType<typeof player>>;
let premium: Awaited<ReturnType<typeof player>>;

test.beforeAll(async ({ browser }) => {
  free = await player(browser, "f", 1);
  premium = await player(browser, "p", 13);
  const { error } = await admin.rpc("billing_sync", {
    p_user: premium.id, p_customer: null, p_subscription: null, p_status: "active",
    p_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  if (error) throw error;
});

test.afterAll(async () => {
  for (const id of users) {
    await admin.from("solves").delete().eq("user_id", id);
    await admin.auth.admin.deleteUser(id);
  }
});

test("free: locked cards with the analyzed count, and no analysis values in the page", async () => {
  const { page, solveId } = free;
  await page.goto("/stats");
  await expect(page.getByTestId("locked-stage-splits")).toContainText("1 of your solves is already analyzed");
  await expect(page.getByTestId("stage-splits")).toHaveCount(0);

  await page.goto(`/stats/solve/${solveId}`);
  await expect(page.getByTestId("locked-splits")).toContainText("You have 1 analyzed solve waiting");
  await expect(page.getByTestId("locked-move-log")).toBeVisible();
  await expect(page.getByTestId("replay")).toBeVisible(); // replays stay free
  await expect(page.getByTestId("cfop-breakdown")).toHaveCount(0);
  await expect(page.getByTestId("move-log")).toHaveCount(0);
  const html = await page.content();
  expect(html).not.toContain("T perm");
  expect(html).not.toContain("OLL 27");
});

test("premium: CFOP breakdown, Move log seeks the replay, reconstruction copies", async () => {
  const { page, solveId } = premium;
  await page.goto(`/stats/solve/${solveId}`);
  const b = page.getByTestId("cfop-breakdown");
  await expect(b).toHaveAttribute("data-method", "cfop");
  await expect(b).toContainText("OLL 27");
  await expect(b).toContainText("T perm");
  await expect(b.getByRole("link", { name: "Drill" }).first()).toHaveAttribute("href", "/trainer/oll/drill?cases=OLL-27");
  const a = analyze(SCRAMBLE, LOG);
  await expect(page.getByTestId("stage-f2l3")).toContainText(((a.stages[3].duration_ms) / 1000).toFixed(2));
  await expect(page.getByTestId("stage-f2l3")).toContainText(((a.stages[3].pause_ms) / 1000).toFixed(2));
  await expect(page.getByTestId("locked-splits")).toHaveCount(0);

  const log = page.getByTestId("move-log");
  await expect(log.getByTestId("move-group")).toHaveCount(7);
  await expect(log.getByTestId("move")).toHaveCount(LOG.length);
  await expect(log.locator("[data-testid=move][data-pause]")).toHaveCount(6); // one recognition pause per stage after the cross
  await expect(page.getByTestId("tps-chart")).toBeVisible();

  // The first move of pair 1 (after the 400ms pause): the replay jumps there and pauses.
  await log.getByTestId("move").nth(4).click();
  await expect(page.getByTestId("replay")).toHaveAttribute("data-state", "paused");
  await expect(page.getByTestId("replay-time-0")).toHaveText(formatTime(LOG[4].t));

  await log.getByTestId("copy-reconstruction").click();
  await expect(log.getByRole("status")).toHaveText("Copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe(reconstruction(SCRAMBLE, LOG, a.stages, { oll: a.oll_case, pll: a.pll_case }, { timeMs: TIME, qtm: QTM }));
});

test("premium: /stats stage splits, slowest cases, recognition pauses", async () => {
  const { page } = premium;
  await page.goto("/stats");
  const panel = page.getByTestId("stage-splits");
  await expect(panel).toHaveAttribute("data-count", "13");
  await expect(panel.getByTestId("split-row")).toHaveCount(2); // last 12 and all (no 100 yet)
  await expect(panel.getByTestId("slowest-oll")).toContainText("OLL 27");
  await expect(panel.getByTestId("slowest-pll")).toContainText("T perm");
  await expect(panel.getByTestId("slowest-pll").getByRole("link", { name: "Drill" })).toHaveAttribute("href", "/trainer/pll/drill?cases=PLL-T");
  // Before pair 1: the 400ms pause plus the 150ms the cross's last move took.
  await expect(panel.getByTestId("pauses")).toContainText("0.55");
  await expect(page.getByTestId("locked-stage-splits")).toHaveCount(0);
});
