// Phase 5: leaderboards and the profile rating graph. A throwaway user is given a
// settled rating and five matches of history this week (rating 5000, far above
// real players, so it ranks first), then everything is deleted.
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.describe.configure({ mode: "serial" }); // one worker → one shared test user

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const username = `e2elb_${Date.now().toString(36)}`.slice(0, 20);
let userId = "";

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email: `${username}@vcl-e2e.test`, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  await admin.from("profiles").update({
    username, rating: 5000, rd: 60, rating_updated_at: new Date().toISOString(), wins: 4, losses: 1, best_single_ms: 9876,
  }).eq("id", userId);
  // Five matches this week: 4900 → 5000 overall.
  const steps = [4900, 4930, 4950, 4940, 4975, 5000];
  const { error: he } = await admin.from("rating_history").insert(
    steps.slice(1).map((after, i) => ({
      user_id: userId, outcome: after > steps[i] ? "win" : "loss",
      rating_before: steps[i], rating_after: after, rd_after: 60,
    })),
  );
  if (he) throw he;
  // Fastest: one clean ranked solve counts; a faster flagged one must not.
  const { error: se } = await admin.from("solves").insert([
    { user_id: userId, scramble: "R U", dnf: false, time_ms: 1777, mode: "ranked", flags: [] },
    { user_id: userId, scramble: "R U2", dnf: false, time_ms: 1555, mode: "ranked", flags: ["LOW_MOVE_COUNT"] },
  ]);
  if (se) throw se;
});

test.afterAll(async () => {
  if (!userId) return;
  await admin.from("rating_history").delete().eq("user_id", userId);
  await admin.from("solves").delete().eq("user_id", userId);
  await admin.auth.admin.deleteUser(userId);
});

test("all-time and weekly leaderboards list a settled player", async ({ page }) => {
  await page.goto("/leaderboard?tab=rating");
  const all = page.getByTestId("leaderboard-all");
  await expect(all.locator("tbody tr").first()).toContainText(username);
  await expect(all.locator("tbody tr").first()).toContainText("9.88");

  await page.getByRole("link", { name: "This week" }).click();
  const weekly = page.getByTestId("leaderboard-weekly");
  const row = weekly.locator("tbody tr", { hasText: username });
  await expect(row).toContainText("+100");
  await expect(row).toContainText("5");
});

test("fastest leaderboard ranks clean ranked singles and ignores flagged ones", async ({ page }) => {
  await page.goto("/leaderboard"); // Fastest is the default tab
  await expect(page.getByRole("link", { name: "Fastest" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("crown-1")).toBeVisible();
  const row = page.getByTestId("leaderboard-fastest").locator("tbody tr", { hasText: username });
  await expect(row).toContainText("1.78");
  await expect(row).not.toContainText("1.56");
  await expect(row.locator("td").last()).toHaveText("1"); // one counted solve
});

test("profile shows the rating graph with a hover readout and a table", async ({ page }) => {
  await page.goto(`/u/${username}`);
  const chart = page.getByTestId("rating-chart");
  await expect(chart).toBeVisible();
  const box = (await chart.locator("svg").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(page.getByTestId("rating-tooltip")).toContainText("match");
  await chart.getByText("Show as table").click();
  await expect(chart.locator("table tbody tr")).toHaveCount(6); // start + 5 matches
});

test("privacy policy and terms are reachable from every page (Google checks the home page)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Privacy" }).click();
  // First visit compiles the page in dev; allow for a loaded machine.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy Policy", { timeout: 20_000 });
  await expect(page.getByText("Google API Services User Data Policy")).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of Service", { timeout: 20_000 });
});
