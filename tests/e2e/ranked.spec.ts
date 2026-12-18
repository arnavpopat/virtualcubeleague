// Phase 4 done-criteria: two browsers play a full async match and ratings move
// correctly, including a DNF via timeout. Runs against the linked dev project
// with throwaway users (admin-generated sign-in links) and deletes everything.
//
// Isolation from real players: matchmaking is real, so test users are rated
// TEST_RATING, far outside any real player's window (max ±600). An earlier
// version without this got matched into a real user's open match.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { updateOneGame } from "../../src/lib/glicko2";
import { inverseOf, keysFor } from "./helpers";

test.describe.configure({ mode: "serial" }); // players must find each other, not another test's match

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const TEST_RATING = 5000;

async function player(browser: Browser, tag: string): Promise<{ page: Page; id: string }> {
  const email = `e2e-${run}-${tag}@vcl-e2e.test`;
  const { data: u, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(u.user.id);
  await admin.from("profiles").update({ username: `e2e${tag}_${run}`.slice(0, 20), rating: TEST_RATING }).eq("id", u.user.id);
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (le) throw le;
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/ranked`);
  await expect(page.getByTestId("play-ranked")).toBeVisible();
  return { page, id: u.user.id };
}

/** Click Ranked → match page → Start. Returns the match id and scramble. */
async function startMatch(page: Page) {
  await page.getByTestId("play-ranked").click();
  await page.waitForURL(/\/ranked\/m\//);
  const matchId = page.url().split("/").pop()!;
  await page.getByTestId("start").click();
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  const scramble = (await page.getByTestId("scramble").textContent())!.trim();
  return { matchId, scramble };
}

async function solve(page: Page, scramble: string, delayMs: number) {
  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key, { delay: delayMs });
}

test.afterAll(async () => {
  const { data: ms } = await admin
    .from("matches").select("id, player_a, player_b")
    .or(users.map((u) => `player_a.eq.${u},player_b.eq.${u}`).join(","));
  // Never delete a match that involves a real player.
  const isTest = (id: string | null) => id === null || users.includes(id);
  const foreign = (ms ?? []).filter((m) => !isTest(m.player_a) || !isTest(m.player_b));
  if (foreign.length) console.warn(`left ${foreign.length} match(es) involving non-test players untouched`);
  const ids = (ms ?? []).filter((m) => isTest(m.player_a) && isTest(m.player_b)).map((m) => m.id);
  if (ids.length) {
    await admin.from("rating_history").delete().in("match_id", ids);
    await admin.from("solves").delete().in("match_id", ids);
    await admin.from("matches").delete().in("id", ids); // cascades participants
  }
  for (const u of users) await admin.auth.admin.deleteUser(u);
});

test("two players: same scramble, faster solve wins, ratings move by Glicko-2", async ({ browser }) => {
  test.setTimeout(90_000);
  const a = await player(browser, "a");
  const b = await player(browser, "b");

  // A creates the match and solves first (fast).
  const { matchId, scramble } = await startMatch(a.page);
  await solve(a.page, scramble, 0);
  await expect(a.page.getByTestId("waiting")).toContainText("Waiting for an opponent");
  await expect(a.page.getByTestId("play-another")).toBeInViewport({ ratio: 1 }); // no scrolling to reach it
  if (process.env.SHOT) {
    await a.page.setViewportSize({ width: 1200, height: 900 });
    await a.page.screenshot({ path: process.env.SHOT });
  }

  // B is matched into A's match, gets the same scramble, solves slower.
  const bm = await startMatch(b.page);
  expect(bm.matchId).toBe(matchId);
  expect(bm.scramble).toBe(scramble);
  await solve(b.page, scramble, 40);

  await expect(b.page.getByTestId("outcome")).toHaveText("You lost");
  await expect(b.page.getByTestId("rating-change")).toContainText(`${TEST_RATING} →`);
  await expect(b.page.getByTestId("play-another")).toBeInViewport({ ratio: 1 });
  await expect(a.page.getByTestId("outcome")).toHaveText("You won", { timeout: 15_000 }); // A's page polls
  // Each side's opponent name links to their profile.
  await expect(b.page.getByTestId("opponent-link")).toHaveAttribute("href", /^\/u\/e2e\w+$/);
  await b.page.getByTestId("opponent-link").click();
  await b.page.waitForURL(/\/u\/e2e\w+$/);
  await b.page.goBack();
  await expect(b.page.getByTestId("outcome")).toHaveText("You lost");

  // Replay: opens on the final position with both official times, then plays through.
  const replay = b.page.getByTestId("replay");
  await expect(replay).toHaveAttribute("data-state", "ended");
  if (process.env.SHOT_RESULT) {
    await b.page.setViewportSize({ width: 1100, height: 1000 });
    await b.page.screenshot({ path: process.env.SHOT_RESULT, fullPage: true });
  }
  await expect(b.page.getByTestId("replay-time-0")).toHaveText((await b.page.getByTestId("my-time").textContent())!);
  await expect(b.page.getByTestId("replay-time-1")).toHaveText((await b.page.getByTestId("their-time").textContent())!);
  await b.page.getByTestId("replay-play").click();
  await expect(replay).toHaveAttribute("data-state", "playing");
  await expect(replay).toHaveAttribute("data-state", "ended", { timeout: 15_000 });

  // Ratings in the DB match the TypeScript reference implementation.
  const { data: rows } = await admin.from("profiles").select("id, rating, rd, wins, losses").in("id", [a.id, b.id]);
  const pa = rows!.find((r) => r.id === a.id)!;
  const pb = rows!.find((r) => r.id === b.id)!;
  const expA = updateOneGame({ r: TEST_RATING, rd: 350, sigma: 0.06 }, { r: TEST_RATING, rd: 350 }, 1);
  const expB = updateOneGame({ r: TEST_RATING, rd: 350, sigma: 0.06 }, { r: TEST_RATING, rd: 350 }, 0);
  expect(pa.rating).toBeCloseTo(expA.r, 3);
  expect(pa.rd).toBeCloseTo(expA.rd, 3);
  expect(pb.rating).toBeCloseTo(expB.r, 3);
  expect([pa.wins, pa.losses, pb.wins, pb.losses]).toEqual([1, 0, 0, 1]);
});

test("abandoning after Start is a DNF at the deadline, and the solver wins", async ({ browser }) => {
  test.setTimeout(90_000);
  const c = await player(browser, "c");
  const d = await player(browser, "d");

  const { matchId, scramble } = await startMatch(c.page);
  await solve(c.page, scramble, 0);
  await expect(c.page.getByTestId("waiting")).toBeVisible();

  // D claims, starts (sees the scramble), then leaves.
  const dm = await startMatch(d.page);
  expect(dm.matchId).toBe(matchId);
  await d.page.reload();
  await expect(d.page.getByTestId("abandoned")).toBeVisible();

  // Fast-forward D's 10-minute deadline and run the cron job.
  await admin.from("participants").update({ deadline_at: new Date(Date.now() - 1000).toISOString() })
    .eq("match_id", matchId).eq("user_id", d.id);
  const { error } = await admin.rpc("housekeeping");
  expect(error).toBeNull();

  await d.page.reload();
  await expect(d.page.getByTestId("outcome")).toHaveText("You lost");
  await expect(d.page.getByTestId("my-time")).toHaveText("DNF");
  await expect(c.page.getByTestId("outcome")).toHaveText("You won", { timeout: 15_000 });
  const { data: dnf } = await admin.from("solves").select("dnf, flags").eq("match_id", matchId).eq("user_id", d.id).single();
  expect(dnf).toMatchObject({ dnf: true, flags: ["TIMEOUT"] });
});

test("giving up with the DNF button submits a DNF, and the opponent wins", async ({ browser }) => {
  test.setTimeout(90_000);
  const e = await player(browser, "e");
  const f = await player(browser, "f");

  const { matchId, scramble } = await startMatch(e.page);
  await e.page.keyboard.press("KeyJ"); // starts the clock
  await expect(e.page.getByTestId("phase")).toHaveAttribute("data-phase", "solving");
  await e.page.getByTestId("give-up").click();
  await expect(e.page.getByTestId("waiting")).toBeVisible();
  const { data: given } = await admin.from("solves").select("dnf, time_ms").eq("match_id", matchId).eq("user_id", e.id).single();
  expect(given).toMatchObject({ dnf: true, time_ms: null });

  const fm = await startMatch(f.page);
  expect(fm.matchId).toBe(matchId);
  await solve(f.page, scramble, 0);
  await expect(f.page.getByTestId("outcome")).toHaveText("You won");
  await expect(e.page.getByTestId("outcome")).toHaveText("You lost", { timeout: 15_000 });
  await expect(e.page.getByTestId("my-time")).toHaveText("DNF");
});

test("'Continue your match' only once Start was pressed; Find match alone holds the same match", async ({ browser }) => {
  const a = await player(browser, "hold");
  await a.page.getByTestId("play-ranked").click();
  await a.page.waitForURL(/\/ranked\/m\//);
  const held = a.page.url().split("/").pop()!;

  // Left without pressing Start: nothing to continue, and Find match returns the same match.
  await a.page.goto("/ranked");
  await expect(a.page.getByTestId("play-ranked")).toHaveText(/^Find match$/);
  await a.page.getByTestId("play-ranked").click();
  await a.page.waitForURL(`**/ranked/m/${held}`);

  // Started (scramble revealed, clock running): now it's "Continue your match".
  await a.page.getByTestId("start").click();
  await expect(a.page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  a.page.once("dialog", (d) => d.accept()); // beforeunload
  await a.page.goto("/ranked");
  await expect(a.page.getByTestId("play-ranked")).toHaveText(/Continue your match/);
});
