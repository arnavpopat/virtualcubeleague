// Phase 11 (free): /stats, /stats/history (+ CSV), /stats/solve/[id], /stats/ranked.
// One throwaway player with seeded solves; deleted afterwards.
import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { formatTime } from "../../src/lib/format";
import { computeStats } from "../../src/lib/stats/averages";
import { inverseOf } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const matches: string[] = [];
let me: { id: string; email: string; username: string };
let page: Page;

// 130 solo solves (every 17th a DNF), 3 daily solves; times are a fixed pseudo-random walk.
const SOLO = Array.from({ length: 130 }, (_, i) => (i % 17 === 16 ? null : 9000 + ((i * 7919) % 6000)));

test.beforeAll(async ({ browser }) => {
  const email = `e2e-stats-${run}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  me = { id: data.user.id, email, username: `st_${run}`.slice(0, 20) };
  await admin.from("profiles").update({ username: me.username, rating: 1600, wins: 2, losses: 1 }).eq("id", me.id);
  const t0 = Date.now() - 200 * 60_000;
  const at = (i: number) => new Date(t0 + i * 60_000).toISOString();
  const { error: e1 } = await admin.from("solves").insert(SOLO.map((t, i) => ({
    user_id: me.id, scramble: "R U F", mode: "solo", dnf: t === null, time_ms: t, qtm: 50, tps: t ? 50000 / t : null,
    moves: inverseOf("R U F").map((m, k) => ({ m, t: (k + 1) * 300 })), created_at: at(i),
  })));
  if (e1) throw e1;
  const { error: e2 } = await admin.from("solves").insert([0, 1, 2].map((k) => ({
    user_id: me.id, scramble: "L D B", mode: "daily", dnf: false, time_ms: 20000 + k, qtm: 60, created_at: at(140 + k),
  })));
  if (e2) throw e2;

  // Ranked: beat a 1500 (−100: "Lower") by 2.5s, lost to a 1900 (+300: "Much higher") by DNF.
  const opp = await admin.auth.admin.createUser({ email: `e2e-stats-${run}-o@vcl-e2e.test`, email_confirm: true });
  users.push(opp.data.user!.id);
  const o = opp.data.user!.id;
  const games = [
    { opp: 1500, mine: 10000, theirs: 12500, outcome: "win" },
    { opp: 1900, mine: null, theirs: 11000, outcome: "loss" },
  ];
  for (const [k, g] of games.entries()) {
    const { data: m } = await admin.from("matches").insert({
      scramble: `ST ${run} ${k}`, player_a: me.id, player_b: o, rating_a: 1600, rating_b: g.opp,
      status: "resolved", winner: g.outcome === "win" ? me.id : o, resolved_at: at(150 + k),
    }).select("id").single();
    matches.push(m!.id);
    const { error: se } = await admin.from("solves").insert([
      { match_id: m!.id, user_id: me.id, scramble: "x", mode: "ranked", dnf: g.mine === null, time_ms: g.mine, created_at: at(150 + k) },
      { match_id: m!.id, user_id: o, scramble: "x", mode: "ranked", dnf: false, time_ms: g.theirs, created_at: at(150 + k) },
    ]);
    if (se) throw se;
    await admin.from("rating_history").insert({
      user_id: me.id, match_id: m!.id, outcome: g.outcome, rating_before: 1600, rating_after: 1600 + (g.outcome === "win" ? 10 : -10), rd_after: 100,
      created_at: at(150 + k),
    });
  }

  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  page = await (await browser.newContext({ acceptDownloads: true })).newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/stats`);
  await page.waitForURL("**/stats");
});

test.afterAll(async () => {
  if (matches.length) {
    await admin.from("rating_history").delete().in("match_id", matches);
    await admin.from("solves").delete().in("match_id", matches);
    await admin.from("matches").delete().in("id", matches);
  }
  for (const id of users) {
    await admin.from("solves").delete().eq("user_id", id);
    await admin.auth.admin.deleteUser(id);
  }
});

test("overview: summary, personal bests, trend chart, mode filter", async () => {
  const all = computeStats([...SOLO, 20000, 20001, 20002, 10000, null]); // chronological: solo, daily, ranked
  await expect(page.getByTestId("stat-solves")).toHaveText(String(SOLO.length + 5));
  await expect(page.getByTestId("pb-single")).toContainText(formatTime(all.pbs.single.best as number));
  await expect(page.getByTestId("pb-ao100")).toContainText(formatTime(Math.round(all.pbs.ao100.best as number)));
  await expect(page.getByTestId("pb-ao1000")).toContainText("–"); // not enough solves
  await expect(page.getByTestId("stat-fastest")).toHaveText(formatTime(all.pbs.single.best as number));
  await expect(page.getByTestId("pb-table")).not.toContainText("Current");
  // Where you stand among all accounts (dev has other players, so only the shape is fixed).
  for (const id of ["solves", "fastest", "mean", "time-solving"]) {
    await expect(page.getByTestId(`pct-${id}`)).toHaveText(/^Top \d+% · #\d+ of \d+$/);
  }
  await expect(page.getByTestId("trend-chart")).toBeVisible();
  const svg = page.getByTestId("trend-chart").locator("svg");
  await svg.scrollIntoViewIfNeeded();
  const box = (await svg.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
  await expect(page.getByTestId("trend-tooltip")).toContainText("ao12");

  // Ranked only: the seeded opponent makes at least two players; my 10.00 beats their 11.00.
  await page.getByTestId("mode-ranked").click();
  await expect(page.getByTestId("stat-solves")).toHaveText("2");
  await expect(page.getByTestId("pct-fastest")).toHaveText(/^Top \d+% · #\d+ of \d+$/);

  await page.getByTestId("mode-daily").click();
  await expect(page.getByTestId("stat-solves")).toHaveText("3");
  await expect(page.getByTestId("pb-single")).toContainText("20.00");
  await page.getByTestId("mode-all").click();
  await expect(page.getByTestId("pb-history")).toContainText("Single");
});

test("history: filter, sort, CSV export; a solve page with its replay", async () => {
  await page.goto("/stats/history");
  await expect(page.getByTestId("history-table").locator("tbody tr")).toHaveCount(100); // first page
  await page.getByTestId("mode-daily").click();
  await expect(page.getByTestId("history-table").locator("tbody tr")).toHaveCount(3);
  await page.getByTestId("mode-solo").click();
  await page.getByLabel("Include DNFs").uncheck();
  const done = SOLO.filter((t) => t !== null) as number[];
  await page.getByLabel("Sort").selectOption("fast");
  await expect(page.getByTestId("history-table").locator("tbody tr").first()).toContainText(formatTime(Math.min(...done)));

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
  const csv = readFileSync((await dl.path())!, "utf8").trim().split("\n");
  expect(csv[0]).toBe("date,mode,time_seconds,dnf,moves_qtm,tps,scramble,solve_id");
  expect(csv).toHaveLength(done.length + 1);

  await page.getByTestId("history-table").locator("tbody tr").first().getByRole("link").click();
  await page.waitForURL(/\/stats\/solve\//);
  await expect(page.getByTestId("solve-page")).toContainText(formatTime(Math.min(...done)));
  await expect(page.getByTestId("replay")).toBeVisible();
  await expect(page.getByTestId("challenge-create")).toBeVisible();
});

test("ranked: win rate by opponent band and time margins", async () => {
  await page.goto("/stats/ranked");
  const bands = page.getByTestId("win-by-band");
  await expect(bands.locator("tr", { hasText: "Lower (50–200 below)" })).toContainText("100%");
  await expect(bands.locator("tr", { hasText: "Much higher" })).toContainText("0%");
  await expect(bands.locator("tr", { hasText: "Even" })).toContainText("–");
  await expect(page.getByTestId("ranked-stats")).toContainText("You DNF'd 1");
  await expect(page.getByTestId("time-margins").locator("tr", { hasText: "2–3s faster" })).toContainText("1");
});

test("logged out: a sign-in prompt", async ({ browser }) => {
  const p = await (await browser.newContext()).newPage();
  await p.goto("/stats");
  await expect(p.getByTestId("stats-signin")).toBeVisible();
});
