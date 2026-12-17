// Phase 7: key cheat sheet, touch-device gate, landing demo cube, admin review,
// shareable match results. Throwaway data on the dev project, deleted afterwards.
import { devices, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const matches: string[] = [];
const SOLVED = /^U{9}R{9}F{9}D{9}L{9}B{9}$/;

async function user(tag: string, extra: Record<string, unknown> = {}) {
  const email = `e2e-p7-${run}-${tag}@vcl-e2e.test`;
  const username = `p7${tag}_${run}`.slice(0, 20);
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { username } });
  if (error) throw error;
  users.push(data.user.id);
  if (Object.keys(extra).length) await admin.from("profiles").update(extra).eq("id", data.user.id);
  return { id: data.user.id, email, username };
}

test.afterAll(async () => {
  if (matches.length) {
    await admin.from("rating_history").delete().in("match_id", matches);
    await admin.from("solves").delete().in("match_id", matches);
    await admin.from("matches").delete().in("id", matches);
  }
  for (const id of users) {
    await admin.from("rating_history").delete().eq("user_id", id).is("match_id", null);
    await admin.from("solves").delete().eq("user_id", id);
    await admin.auth.admin.deleteUser(id);
  }
});

test("? opens the key cheat sheet without turning the cube; Esc closes it", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.keyboard.press("Shift+Slash"); // "?" (Slash alone is d′)
  await expect(page.getByTestId("key-help")).toBeVisible();
  await expect(page.getByTestId("key-help")).toContainText("Rotations");
  expect(await page.evaluate(() => window.__vcl?.facelets())).toMatch(SOLVED);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("key-help")).toBeHidden();
});

test("clicking 'keys' in Solo opens the cheat sheet; Space afterwards starts a solve, not the sheet", async ({ page }) => {
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByTestId("show-keys").click();
  await expect(page.getByTestId("key-help")).toContainText("Rotations");
  // Covers the window, scrolled or not (a held page-enter translate once pinned it to the page).
  await page.waitForTimeout(400);
  const sheet = (await page.getByRole("dialog", { name: "Keyboard shortcuts" }).boundingBox())!;
  expect(sheet.y, "sheet top").toBeGreaterThanOrEqual(0);
  expect(sheet.y + sheet.height, "sheet bottom").toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("key-help")).toBeHidden();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  await expect(page.getByTestId("key-help")).toBeHidden();
});

test("touch-only devices see 'desktop keyboard required' until they confirm a keyboard", async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  await page.goto("/solo");
  await expect(page.getByTestId("keyboard-required")).toBeVisible();
  await page.getByTestId("have-keyboard").tap();
  await expect(page.getByTestId("keyboard-required")).toBeHidden();
  await ctx.close();
});

test("landing page: the demo cube solves itself; signed-out CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("cta-primary")).toHaveText("Play ranked");
  await expect(page.getByTestId("cta-primary")).toHaveAttribute("href", "/login?next=/ranked");
  const demo = page.getByTestId("demo-cube");
  await expect(demo).toHaveAttribute("data-state", "solving", { timeout: 10_000 });
  await expect(demo).toHaveAttribute("data-state", "solved", { timeout: 20_000 });
  await expect(demo).toHaveAttribute("data-state", "scrambled", { timeout: 10_000 }); // and on to the next one
});

test("landing page: reduced motion shows a still cube", async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await page.goto("/");
  await expect(page.getByTestId("demo-cube")).toHaveAttribute("data-state", "still");
});

test("admin: hidden from others; an admin reviews a flagged solve with its replay", async ({ browser, page }) => {
  expect((await page.goto("/admin"))?.status()).toBe(404);

  const cheater = await user("cheat");
  const scramble = "R U F' L2 D";
  const moves = inverseOf(scramble).map((m, i) => ({ m, t: i * 40 }));
  const { data: s } = await admin.from("solves").insert({
    user_id: cheater.id, scramble, time_ms: 160, qtm: 6, htm: 5, tps: 37.5, mode: "solo",
    moves, flags: ["LOW_MOVE_COUNT", "HIGH_TPS"],
  }).select("id").single();

  const boss = await user("admin", { is_admin: true });
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: boss.email });
  const ap = await (await browser.newContext()).newPage();
  await ap.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/admin`);
  await ap.waitForURL("**/admin");
  const row = ap.getByTestId("admin-solves").locator("tr", { hasText: cheater.username });
  await expect(row).toContainText("LOW_MOVE_COUNT");
  await row.getByRole("link").click();
  await ap.waitForURL(`**/admin/solves/${s!.id}`);
  await expect(ap.getByTestId("flag-list")).toContainText("solver-length solution");
  await expect(ap.getByTestId("replay")).toHaveAttribute("data-state", "ended");

  // Approve on the solve page: it leaves "To review" and shows under "Reviewed".
  await ap.getByTestId("review-approve").click();
  await expect(ap.getByTestId("review")).toHaveAttribute("data-verdict", "approved");
  const { data: r } = await admin.from("solve_reviews").select("verdict, reviewed_by").eq("solve_id", s!.id).single();
  expect(r).toEqual({ verdict: "approved", reviewed_by: boss.id });
  await ap.goto("/admin");
  await expect(ap.getByTestId("admin-solves").locator("tr", { hasText: cheater.username })).toHaveCount(0);
  await ap.getByRole("link", { name: "Reviewed" }).click();
  const reviewed = ap.getByTestId("admin-solves").locator("tr", { hasText: cheater.username });
  await expect(reviewed.getByTestId("review")).toHaveAttribute("data-verdict", "approved");

  // Undo, then Remove from the list.
  await reviewed.getByTestId("review-undo").click();
  await expect(reviewed).toHaveCount(0); // the refreshed "Reviewed" list no longer has it
  await ap.goto("/admin");
  const open = ap.getByTestId("admin-solves").locator("tr", { hasText: cheater.username });
  await open.getByTestId("review-remove").click();
  await expect(open).toHaveCount(0);
  const { data: r2 } = await admin.from("solve_reviews").select("verdict").eq("solve_id", s!.id).single();
  expect(r2?.verdict).toBe("removed");
});

test("share a result: public page shows only the sharer; preview image renders", async ({ page, request }) => {
  const a = await user("win");
  const b = await user("lose");
  const { data: m } = await admin.from("matches").insert({
    scramble: "R U", player_a: a.id, player_b: b.id, rating_a: 1500, rating_b: 1600, status: "resolved", winner: a.id, resolved_at: new Date().toISOString(),
  }).select("id").single();
  matches.push(m!.id);
  await admin.from("solves").insert([
    { match_id: m!.id, user_id: a.id, scramble: "R U", time_ms: 12340, mode: "ranked" },
    { match_id: m!.id, user_id: b.id, scramble: "R U", time_ms: 15000, mode: "ranked" },
  ]);
  await admin.from("rating_history").insert([
    { user_id: a.id, match_id: m!.id, outcome: "win", rating_before: 1500, rating_after: 1520, rd_after: 200 },
    { user_id: b.id, match_id: m!.id, outcome: "loss", rating_before: 1600, rating_after: 1580, rd_after: 200 },
  ]);

  await page.goto(`/share/${m!.id}/${a.username}`);
  const card = page.getByTestId("share");
  await expect(card).toContainText(`${a.username} won a ranked match`);
  await expect(card).toContainText("12.34");
  await expect(card).toContainText("+20");
  await expect(card).toContainText("1600-rated opponent");
  await expect(card).not.toContainText(b.username); // opponent anonymized
  await expect(card).not.toContainText("15.00");

  expect((await page.goto(`/share/${m!.id}/nobody_here`))?.status()).toBe(404);
  const img = await request.get(`/share/${m!.id}/${a.username}/opengraph-image`);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");
});

test("ranked page: rating card with tier, progress, place and stats; rating history", async ({ browser }) => {
  // Provisional (rd 350) so this throwaway player never shows on the real leaderboard.
  const p = await user("card", { rating: 1639, rd: 350, wins: 3, losses: 1, draws: 0 });
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  await admin.from("rating_history").insert([
    { outcome: "win", rating_before: 1500, rating_after: 1560, created_at: ago(60) },
    { outcome: "win", rating_before: 1560, rating_after: 1660, created_at: ago(20) },
    { outcome: "loss", rating_before: 1660, rating_after: 1600, created_at: ago(3) },
    { outcome: "win", rating_before: 1600, rating_after: 1639, created_at: ago(0.001) },
  ].map((r) => ({ ...r, user_id: p.id, rd_after: 350 })));
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: p.email });
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/ranked`);
  await page.waitForURL("**/ranked");
  await expect(page.getByTestId("rank-rating")).toHaveText("1,639");
  await expect(page.getByTestId("rank-tier")).toHaveText("Advanced");
  await expect(page.getByTestId("rank-to-next")).toHaveText("161 pts to go");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
  await expect(page.getByTestId("stat-matches")).toHaveText("4");
  await expect(page.getByTestId("stat-win-rate")).toHaveText("75.0%");
  await expect(page.getByTestId("stat-streak")).toHaveText("1");
  await expect(page.getByTestId("stat-best-streak")).toHaveText("2");
  // Provisional players still get a place: where they'd rank among established players.
  await expect(page.getByTestId("rank-place")).toHaveText(/^#[\d,]+$/);
  await expect(page.getByTestId("rank-place")).toHaveAttribute("href", "/leaderboard");
  await expect(page.getByTestId("play-ranked")).toBeVisible();

  // Rating history: change this week / month, peak, and the 7 / 30 / all-time ranges.
  const hist = page.getByTestId("rating-history");
  await expect(hist.getByTestId("hist-week")).toHaveText("−21");
  await expect(hist.getByTestId("hist-month")).toHaveText("+79");
  await expect(hist.getByTestId("hist-peak")).toHaveText("1,660");
  const rows = hist.locator("table tbody tr");
  await expect(rows).toHaveCount(4); // 30 days (default): start + 3 matches
  await hist.getByTestId("range-7d").click();
  await expect(rows).toHaveCount(3);
  await hist.getByTestId("range-all").click();
  await expect(rows).toHaveCount(5);
  await expect(hist.getByTestId("range-all")).toHaveAttribute("aria-pressed", "true");
});
