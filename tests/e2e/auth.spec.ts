// Phase 3 done-criteria: sign in, set username, solo solves appear in history.
// Signs in without email: the admin API creates a throwaway user and a magic
// link token, which the app redeems at /auth/confirm. Runs against the linked
// (dev) Supabase project and deletes everything it created.
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf, keysFor } from "./helpers";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const created: string[] = [];
const run = Date.now().toString(36);

async function signIn(page: Page, tag: string, next = "/solo") {
  const email = `e2e-${run}-${tag}@vcl-e2e.test`;
  const { data: u, error: ue } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (ue) throw ue;
  created.push(u.user.id);
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (le) throw le;
  await page.goto(`/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=${next}`);
}

test.afterAll(async () => {
  for (const id of created) {
    await admin.from("solves").delete().eq("user_id", id); // solves → profiles has no cascade
    await admin.auth.admin.deleteUser(id); // cascades to profiles
  }
});

test("sign in, claim a username, save a solo solve, see it on the profile", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const username = `e2e_${run}`.slice(0, 20);

  await signIn(page, "a");
  await expect(page).toHaveURL(/\/onboarding\?next=%2Fsolo$/);
  await page.getByPlaceholder("username").fill(username);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("username-error")).toContainText("13 and older"); // accounts are 13+
  await page.getByTestId("age-confirm").check();
  await page.getByRole("button", { name: "Continue" }).click();
  // The server action's first run compiles on the dev server; allow for a cold start under load.
  await expect(page).toHaveURL(/\/solo$/, { timeout: 30_000 });
  await expect(page.getByTestId("me")).toHaveText(username);

  // Same name in different case is taken (unique on lower(username)).
  const other = await browser.newPage();
  await signIn(other, "b");
  await other.getByPlaceholder("username").fill(username.toUpperCase());
  await other.getByTestId("age-confirm").check();
  await other.getByRole("button", { name: "Continue" }).click();
  await expect(other.getByTestId("username-error")).toHaveText("That username is taken.");
  await other.close();

  // Signed-in solo: server random-state scramble, saved after solving.
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.keyboard.press("Space");
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  const scramble = (await page.getByTestId("scramble").textContent())?.trim() ?? "";
  expect(scramble.split(" ").length).toBeLessThan(25); // random-state (~20), not the 25-move local one
  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key);
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "done");
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");

  await page.goto(`/u/${username.toUpperCase()}`);
  await expect(page).toHaveURL(new RegExp(`/u/${username}$`)); // canonical case
  await expect(page.getByTestId("solo-history").locator("li")).toHaveCount(1);
});

test("solo submit rejects scrambles the server didn't issue", async ({ page }) => {
  await signIn(page, "c", "/settings");
  const res = await page.request.post("/api/solo/submit", {
    data: { scramble: "R", token: `${Date.now()}.forged`, moves: [{ m: "R'", t: 0 }], inspection_ms: 0 },
  });
  expect(res.status()).toBe(400);
  const anon = await page.request.post("/api/solo/submit", { data: {}, headers: { cookie: "" } });
  expect([400, 401]).toContain(anon.status());
});
