// Phase 14: Daily Scramble + Daily Comp. Plays today's real events on the dev project with
// throwaway players (and one guest), then deletes their results. Not for production: test
// players would show on the real daily leaderboard until cleanup.
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf, keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const events: string[] = [];

async function user(tag: string, extra: Record<string, unknown> = {}) {
  const email = `e2e-daily-${run}-${tag}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const username = `dy${tag}_${run}`.slice(0, 20);
  await admin.from("profiles").update({ username, ...extra }).eq("id", data.user.id);
  return { id: data.user.id, email, username };
}

async function signIn(page: Page, email: string, next: string) {
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=${next}`);
  await page.waitForURL(`**${next}`);
}

/** Start the next attempt and solve it with the keyboard. */
async function playAttempt(page: Page) {
  await page.getByTestId("daily-start").click();
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  const scramble = (await page.getByTestId("scramble").textContent())!.trim();
  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key, { delay: 15 });
}

test.beforeAll(async () => {
  const { error } = await admin.rpc("ensure_daily_events");
  if (error) throw error;
});

test.afterAll(async () => {
  if (users.length) {
    await admin.from("daily_removals").delete().in("user_id", users);
    await admin.from("solves").delete().in("user_id", users);
    await admin.from("participants").delete().in("user_id", users);
  }
  if (events.length) await admin.from("daily_events").delete().in("id", events);
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

test("guest plays the Daily Scramble: no account, result, share text, leaderboard as Guest", async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await expect(page.getByTestId("landing-daily")).toContainText("Daily Scramble #");
  await page.getByTestId("landing-daily").click();
  await page.waitForURL("**/daily/scramble");

  await playAttempt(page); // Start creates the guest session first
  const result = page.getByTestId("daily-result");
  await expect(result).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("daily-time")).toHaveText(/^\d+\.\d\d$/);
  await expect(page.getByTestId("daily-rank")).toContainText(/\d+(st|nd|rd|th) of \d+ · Top \d+%/);
  await expect(page.getByTestId("share-text")).toContainText(/VCL Daily Scramble #\d+\n⏱ \d+\.\d\d · \d+ moves · [\d.]+ TPS\n🏆 Top/);
  await expect(page.getByTestId("guest-cta")).toContainText("Sign up to keep your streak");
  const mine = page.locator("tr[data-me]");
  await expect(mine).toContainText(/Guest \d{4}/);
  const guestId = (await mine.getAttribute("data-user"))!;
  users.push(guestId);

  // A guest's share link uses their id; the page names them only as Guest NNNN.
  const { data: ev } = await admin.from("daily_events").select("number").eq("kind", "scramble")
    .eq("day", new Date().toISOString().slice(0, 10)).single();
  await expect(page.getByTestId("share-image")).toHaveAttribute("href", `/share/daily/scramble/${ev!.number}/${guestId}/opengraph-image`);
  const shared = await (await browser.newContext()).newPage();
  await shared.goto(`/share/daily/scramble/${ev!.number}/${guestId}`);
  await expect(shared.getByTestId("share-daily")).toContainText(/Guest \d{4} placed \d+(st|nd|rd|th) of \d+/);

  // One attempt only; the comp needs an account.
  await page.reload();
  await expect(page.getByTestId("daily-result")).toBeVisible();
  await expect(page.getByTestId("daily-start")).toHaveCount(0);
  await page.goto("/daily/comp");
  await expect(page.getByTestId("comp-signin")).toBeVisible();
  await expect(page.getByTestId("daily-start")).toHaveCount(0);
});

test("account plays the Daily Comp: a refresh mid-attempt is a DNF, then WCA Ao5 and rank", async ({ browser }) => {
  test.setTimeout(120_000);
  const dana = await user("dana");
  const page = await (await browser.newContext()).newPage();
  await signIn(page, dana.email, "/daily/comp");

  // Attempt 1: reveal, then refresh mid-inspection -> left unfinished.
  await page.getByTestId("daily-start").click();
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  page.once("dialog", (d) => d.accept()); // beforeunload
  await page.reload();
  await expect(page.getByTestId("unfinished")).toContainText("Attempt 1 was left unfinished");
  await expect(page.getByTestId("daily-start")).toHaveText("Start attempt 2");

  for (let i = 1; i < 5; i++) {
    await playAttempt(page);
    await expect(page.getByTestId(`attempt-${i}`)).toHaveText(/\d+\.\d\d/, { timeout: 15_000 });
  }
  await expect(page.getByTestId("daily-result")).toBeVisible();
  await expect(page.getByTestId("attempt-0")).toHaveText("(DNF)"); // the abandoned attempt, dropped as the worst
  await expect(page.getByTestId("daily-average")).toHaveText(/^\d+\.\d\d$/);
  await expect(page.getByTestId("daily-rank")).toContainText(/of \d+ · Top \d+%/);
  await expect(page.getByTestId("share-text")).toContainText(/VCL Daily Comp #\d+ · Ao5 \d+\.\d\d\n🟥 \(DNF\)/);
  // Finished: everyone's times are visible to me now.
  await expect(page.locator("tr[data-me]")).toContainText("(DNF)");

  // The share page names only dana; the preview image renders.
  const { data: ev } = await admin.from("daily_events").select("number").eq("kind", "comp")
    .eq("day", new Date().toISOString().slice(0, 10)).single();
  const shared = await (await browser.newContext()).newPage();
  await shared.goto(`/share/daily/comp/${ev!.number}/${dana.username}`);
  await expect(shared.getByTestId("share-daily")).toContainText(`${dana.username} placed`);
  await expect(shared.getByTestId("share-daily")).toContainText("(DNF)");
  const img = await shared.request.get(`/share/daily/comp/${ev!.number}/${dana.username}/opengraph-image`);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");

  const { data: solves } = await admin.from("solves").select("attempt_idx, dnf, flags").eq("user_id", dana.id).order("attempt_idx");
  expect(solves!.map((s) => s.dnf)).toEqual([true, false, false, false, false]);
  expect(solves![0].flags).toContain("ABANDONED");
});

test("a past day: archive leaderboard and replays are open to everyone", async ({ page }) => {
  const finn = await user("finn");
  const number = 900_000 + Math.floor(Math.random() * 90_000);
  const day = "2020-01-01";
  const scrambles = ["R U", "F R", "U F", "L D", "B L"];
  const { data: e, error } = await admin.from("daily_events").insert({
    day, kind: "comp", number, scrambles, starts_at: `${day}T00:00:00Z`, ends_at: "2020-01-02T00:00:00Z",
  }).select("id").single();
  if (error) throw error;
  events.push(e!.id);
  await admin.from("solves").insert(scrambles.map((s, i) => ({
    user_id: finn.id, scramble: s, mode: "daily", daily_event_id: e!.id, attempt_idx: i, time_ms: 10_000 + i * 1000, qtm: 2,
    moves: inverseOf(s).map((m, k) => ({ m, t: (k + 1) * 400 })),
  })));

  await page.goto(`/daily/comp/${number}`); // logged out
  const row = page.locator(`tr[data-user="${finn.id}"]`);
  await expect(row).toContainText(finn.username);
  await expect(row).toContainText("12.00"); // Ao5 of 10..14
  await expect(row).toContainText("(10.00)  11.00  12.00  13.00  (14.00)");
  await row.getByRole("link").click();
  await expect(page.getByTestId("daily-replays")).toBeVisible();
  await expect(page.getByTestId("replay")).toBeVisible();
});

test("admin removes a Daily Comp result, then restores it", async ({ browser }) => {
  const boss = await user("boss", { is_admin: true });
  const { data: dana } = await admin.from("profiles").select("id").eq("username", `dydana_${run}`.slice(0, 20)).single();
  const page = await (await browser.newContext()).newPage();
  await signIn(page, boss.email, "/admin");
  const row = page.getByTestId("admin-daily").locator(`tr[data-user="${dana!.id}"]`);
  await expect(row).toBeVisible();
  await row.getByTestId("daily-remove").click();
  await expect(page.getByTestId("admin-daily-removed")).toContainText(`dydana_${run}`.slice(0, 20));
  await page.goto("/daily/comp");
  await expect(page.locator(`tr[data-user="${dana!.id}"]`)).toHaveCount(0);

  await page.goto("/admin");
  await page.getByTestId("admin-daily-removed").getByTestId("daily-restore").click();
  await expect(page.getByTestId("admin-daily").locator(`tr[data-user="${dana!.id}"]`)).toBeVisible();
});
