// Phase 15: challenge links ("beat my time on this scramble") and share buttons.
// Throwaway players (and the guest who takes the challenge), deleted afterwards.
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf, keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const matches: string[] = [];
const RATING = 6500; // far from every other test, so no one is matched into these

async function user(tag: string) {
  const email = `e2e-ch-${run}-${tag}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const username = `ch${tag}_${run}`.slice(0, 20);
  await admin.from("profiles").update({ username, rating: RATING, rd: 80, rating_updated_at: new Date().toISOString() }).eq("id", data.user.id);
  return { id: data.user.id, email, username };
}

async function signIn(page: Page, email: string, next: string) {
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=${next}`);
  await page.waitForURL(`**${next}`);
}

function freshScramble(): string {
  const faces = "URFDLB";
  const out: string[] = [];
  while (out.length < 9) {
    const f = faces[Math.floor(Math.random() * 6)];
    if (out.length && out[out.length - 1][0] === f) continue;
    out.push(f + ["", "'", "2"][Math.floor(Math.random() * 3)]);
  }
  return out.join(" ");
}

test.afterAll(async () => {
  if (matches.length) {
    await admin.from("rating_history").delete().in("match_id", matches);
    await admin.from("solves").delete().in("match_id", matches); // cascades their challenges and attempts
    await admin.from("matches").delete().in("id", matches);
  }
  if (users.length) {
    await admin.from("challenges").delete().in("creator", users);
    await admin.from("solves").delete().in("user_id", users);
    await admin.from("participants").delete().in("user_id", users);
  }
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

test("challenge a friend from a ranked result; a logged-out guest takes it", async ({ browser }) => {
  test.setTimeout(90_000);
  const cara = await user("cara");
  const cbob = await user("cbob");
  const scramble = freshScramble();
  const solution = inverseOf(scramble);
  const moves = solution.map((m, i) => ({ m, t: Math.round(((i + 1) * 9000) / solution.length) }));
  const { data: m } = await admin.from("matches").insert({
    scramble, player_a: cara.id, player_b: cbob.id, rating_a: RATING, rating_b: RATING,
    status: "resolved", winner: cara.id, resolved_at: new Date().toISOString(),
  }).select("id").single();
  matches.push(m!.id);
  await admin.from("solves").insert([
    { match_id: m!.id, user_id: cara.id, scramble, time_ms: 9000, qtm: solution.length, mode: "ranked", moves },
    { match_id: m!.id, user_id: cbob.id, scramble, time_ms: 9500, qtm: solution.length, mode: "ranked", moves },
  ]);
  await admin.from("rating_history").insert([
    { user_id: cara.id, match_id: m!.id, outcome: "win", rating_before: RATING, rating_after: RATING + 10, rd_after: 80 },
    { user_id: cbob.id, match_id: m!.id, outcome: "loss", rating_before: RATING, rating_after: RATING - 10, rd_after: 80 },
  ]);

  // Cara makes the link from her match result; the share button offers the preview image too.
  const cp = await (await browser.newContext()).newPage();
  await signIn(cp, cara.email, `/ranked/m/${m!.id}`);
  await expect(cp.getByTestId("share-image")).toHaveAttribute("href", `/share/${m!.id}/${cara.username}/opengraph-image`);
  await cp.getByTestId("challenge-create").click();
  const code = (await cp.getByTestId("challenge-link").getAttribute("data-code"))!;
  expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);

  // A logged-out visitor takes it: no account needed.
  const gp = await (await browser.newContext()).newPage();
  await gp.goto(`/c/${code}`);
  await expect(gp.getByTestId("challenge")).toContainText(`Beat ${cara.username}'s 9.00`);
  await expect(gp.getByTestId("challenge")).toContainText("0 attempts so far");
  await gp.getByTestId("challenge-start").click();
  await expect(gp.getByTestId("scramble")).toHaveText(scramble);
  for (const key of keysFor(solution)) await gp.keyboard.press(key, { delay: 15 });
  await expect(gp.getByTestId("challenge-outcome")).toContainText(`You beat ${cara.username}`, { timeout: 15_000 });
  const results = gp.getByTestId("challenge-results");
  await expect(results.locator("li")).toHaveCount(2);
  await expect(results.locator("li").first()).toContainText(/Guest \d{4}/); // faster, so first
  await expect(gp.getByTestId("replay")).toBeVisible();
  await expect(gp.getByTestId("challenge-create")).toBeVisible(); // pass it on
  const { data: guestRow } = await admin.from("solves").select("user_id").eq("mode", "challenge").eq("scramble", scramble).single();
  users.push(guestRow!.user_id);

  // One attempt only.
  await gp.reload();
  await expect(gp.getByTestId("challenge-start")).toHaveCount(0);

  // The creator sees the result and the replay against the challenger.
  await cp.goto(`/c/${code}`);
  await expect(cp.getByTestId("challenge")).toContainText("1 attempt so far");
  await expect(cp.getByTestId("challenge-start")).toHaveCount(0);
  await expect(cp.getByTestId("replay")).toBeVisible();

  const img = await cp.request.get(`/c/${code}/opengraph-image`);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");
});

test("challenge a friend from a solo solve", async ({ browser }) => {
  const sam = await user("sam");
  const page = await (await browser.newContext()).newPage();
  // A slow session check (as on production): Space right away must still give a saved solve.
  await page.route("**/auth/v1/user", async (r) => { await new Promise((ok) => setTimeout(ok, 3000)); await r.continue(); });
  await signIn(page, sam.email, "/solo");
  await page.locator("canvas").first().waitFor(); // the cube is mounted and listening for keys
  await page.keyboard.press("Space");
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  const scramble = (await page.getByTestId("scramble").textContent())!.trim();
  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
  await page.getByTestId("challenge-create").click();
  await expect(page.getByTestId("challenge-link")).toHaveAttribute("data-code", /^[A-HJKMNP-Z2-9]{8}$/);
});

test("the Ranked page's live-room button is 'Play a friend'", async ({ browser }) => {
  const pat = await user("pat");
  const page = await (await browser.newContext()).newPage();
  await signIn(page, pat.email, "/ranked");
  await expect(page.getByTestId("create-room")).toHaveText(/Play a friend/);
});
