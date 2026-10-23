// Self-serve account deletion and guest → account upgrade (docs/TODO.md items).
// Throwaway users on the dev project; everything created is deleted afterwards.
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const created: string[] = [];
const PASSWORD = "account-test-pass-1";

test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
});

test("delete account from Settings: confirmation, then login, profile and data are gone", async ({ page }) => {
  const email = `e2e-acct-${run}-del@vcl-e2e.test`;
  const username = `acctdel_${run}`.slice(0, 20);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { username } });
  if (error) throw error;
  const id = data.user.id;
  created.push(id);
  await admin.from("solves").insert({ user_id: id, scramble: "R U", time_ms: 15000, mode: "solo" });

  await page.goto("/login");
  const form = page.getByTestId("signin-form");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(PASSWORD);
  await form.getByTestId("signin").click();
  await page.waitForURL("**/ranked");

  await page.goto("/settings");
  await page.getByTestId("delete-open").click();
  const box = page.getByTestId("delete-account");
  await box.getByLabel("Confirm account deletion").fill("not-my-name");
  await expect(box.getByTestId("delete-confirm")).toBeDisabled();
  await box.getByLabel("Confirm account deletion").fill(username);
  await box.getByTestId("delete-confirm").click();
  await page.waitForURL("**/?deleted=1");
  await expect(page.getByTestId("deleted-notice")).toBeVisible();
  await expect(page.getByTestId("sign-in")).toBeVisible(); // signed out

  const { data: gone } = await admin.auth.admin.getUserById(id);
  expect(gone.user).toBeNull();
  const { count: profiles } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("id", id);
  const { count: solves } = await admin.from("solves").select("id", { count: "exact", head: true }).eq("user_id", id);
  expect([profiles, solves]).toEqual([0, 0]);
});

test("a guest upgrades to a real account and keeps the same account (id, history)", async ({ page }) => {
  // Become a guest the way players do: "Join as guest" on a room link. The room
  // doesn't exist, which is fine: the guest session is what we need.
  await page.goto("/r/AAAAAA");
  await page.getByTestId("join-guest").click();
  await expect(page.getByTestId("room-error")).toBeVisible();

  await page.goto("/login");
  await expect(page.getByTestId("guest-banner")).toBeVisible();
  const form = page.getByTestId("register-form");
  const username = `acctup_${run}`.slice(0, 20);
  const email = `e2e-acct-${run}-up@vcl-e2e.test`;
  await form.getByLabel("Username").fill(username);
  await expect(form.getByTestId("username-status")).toHaveText("Available");
  await form.getByLabel("Email", { exact: true }).fill(email);
  await form.getByLabel("Confirm email").fill(email);
  await form.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await form.getByLabel("Confirm password").fill(PASSWORD);

  // The upgrade is an update of the *current* (guest) user, not a new sign-up.
  // Intercept it so no email is sent; read the guest's id from its access token.
  let guestId = "";
  let sent: { email?: string; password?: string; data?: { username?: string } } = {};
  await page.route("**/auth/v1/signup**", () => { throw new Error("guest upgrade must not create a new account"); });
  await page.route("**/auth/v1/user**", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    sent = route.request().postDataJSON();
    const jwt = (route.request().headers().authorization ?? "").replace("Bearer ", "");
    guestId = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;
    await route.fulfill({ json: { id: guestId, aud: "authenticated", role: "authenticated", is_anonymous: true, new_email: email } });
  });
  await form.getByTestId("age-confirm").check();
  await form.getByTestId("register").click();
  await expect(page.getByTestId("register-sent")).toContainText("still playing as a guest");
  expect(sent).toMatchObject({ email, password: PASSWORD, data: { username, age_13_plus: true } });
  created.push(guestId);

  // What clicking the emailed link does: the email is confirmed and the account stops being
  // anonymous. (Only the email: setting a password via the admin API would revoke the
  // guest's sessions, which the real flow doesn't do; the player set it themselves.)
  const { error } = await admin.auth.admin.updateUserById(guestId, {
    email, email_confirm: true, user_metadata: { username },
  });
  if (error) throw error;
  await page.unrouteAll();
  await page.goto("/me");
  await page.waitForURL(`**/u/${username}`);

  const { data: prof } = await admin.from("profiles").select("id, username, is_guest").eq("id", guestId).single();
  expect(prof).toEqual({ id: guestId, username, is_guest: false });
});
