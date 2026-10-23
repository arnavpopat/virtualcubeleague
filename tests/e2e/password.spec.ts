// Email + password auth: register (username chosen at sign-up), sign in, errors,
// forgot password. Accounts are made with the admin API (the database trigger still
// sets the username from sign-up metadata) and the register submit is intercepted,
// so no real emails are sent (the built-in mailer allows only a few per hour).
import { execFileSync } from "node:child_process";
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const created: string[] = [];
const PASSWORD = "correct-horse-1";

async function account(tag: string, opts: { username?: string; confirmed?: boolean } = {}) {
  const email = `e2e-pw-${run}-${tag}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: opts.confirmed ?? true,
    user_metadata: opts.username ? { username: opts.username } : {},
  });
  if (error) throw error;
  created.push(data.user.id);
  return { email, id: data.user.id };
}

/**
 * Make a throwaway user look like a Google sign-up: no stored password. Accounts made
 * via the admin API or sign-in links get a hidden random password, so clear it with
 * the linked Supabase CLI (local e2e only; this test user is deleted afterwards).
 */
function makePasswordless(userId: string) {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error("bad id");
  execFileSync("supabase", ["db", "query", "--linked", `update auth.users set encrypted_password = '' where id = '${userId}'`], { stdio: "ignore" });
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  const form = page.getByTestId("signin-form");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByTestId("signin").click();
}

test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

test("register form: live username check, validation, and what it sends", async ({ page }) => {
  const taken = `pwtaken_${run}`.slice(0, 20);
  await account("taken", { username: taken });
  await page.goto("/login");
  const form = page.getByTestId("register-form");

  await form.getByLabel("Username").fill(taken.toUpperCase());
  await expect(form.getByTestId("username-status")).toHaveText("That username is taken.");
  const wanted = `pwnew_${run}`.slice(0, 20);
  await form.getByLabel("Username").fill(wanted);
  await expect(form.getByTestId("username-status")).toHaveText("Available");

  await form.getByLabel("Email", { exact: true }).fill(`new-${run}@vcl-e2e.test`);
  await form.getByLabel("Confirm email").fill(`other-${run}@vcl-e2e.test`);
  await form.getByLabel("Password", { exact: true }).fill("short");
  await form.getByLabel("Confirm password").fill("short");
  await form.getByTestId("register").click();
  await expect(form.getByTestId("register-error")).toHaveText("Emails don't match.");
  await form.getByLabel("Confirm email").fill(`new-${run}@vcl-e2e.test`);
  await form.getByTestId("register").click();
  await expect(form.getByTestId("register-error")).toContainText("at least 8");
  await form.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await form.getByLabel("Confirm password").fill(PASSWORD);
  await form.getByTestId("register").click();
  await expect(form.getByTestId("register-error")).toContainText("13 and older"); // the age box comes last
  await form.getByTestId("age-confirm").check();

  // Intercept the sign-up call: check the payload, answer like Supabase does when
  // email confirmation is on (no session), without sending an email.
  let sent: { email?: string; password?: string; data?: { username?: string } } = {};
  let redirectTo = "";
  await page.route("**/auth/v1/signup**", async (route) => {
    sent = route.request().postDataJSON();
    redirectTo = new URL(route.request().url()).searchParams.get("redirect_to") ?? "";
    await route.fulfill({ json: { id: "00000000-0000-0000-0000-000000000000", email: sent.email, identities: [{}] } });
  });
  await form.getByTestId("register").click();
  await expect(page.getByTestId("register-sent")).toContainText(`new-${run}@vcl-e2e.test`);
  expect(sent).toMatchObject({ email: `new-${run}@vcl-e2e.test`, password: PASSWORD, data: { username: wanted, age_13_plus: true } });
  // Confirmation links land on /auth/confirm (token hash), then your profile.
  expect(new URL(redirectTo).pathname).toBe("/auth/confirm");
  expect(new URL(redirectTo).searchParams.get("next")).toBe("/me");
});

test("default-template link opened on another device: email confirmed, asked to sign in", async ({ page }) => {
  // A PKCE code this browser can't exchange (it didn't start the flow).
  await page.goto("/auth/confirm?next=%2Franked&code=not-from-this-browser");
  await page.waitForURL(/\/login\?notice=confirmed/);
  await expect(page.getByTestId("login-notice")).toHaveText("Your email is confirmed. Sign in to continue.");
  await page.goto("/auth/confirm?next=%2Freset-password&code=not-from-this-browser");
  await expect(page.getByTestId("login-notice")).toContainText("same browser");
});

test("confirmation link works in a different browser than the one that registered", async ({ browser }) => {
  // generateLink(signup) creates the unconfirmed account (username in metadata) and
  // returns the same token the "Confirm signup" email carries, without sending it.
  const email = `e2e-pw-${run}-xdev@vcl-e2e.test`;
  const username = `pwxdev_${run}`.slice(0, 20);
  const { data: link, error } = await admin.auth.admin.generateLink({
    type: "signup", email, password: PASSWORD, options: { data: { username } },
  });
  if (error) throw error;
  created.push(link.user.id);
  // A fresh context = another device: no cookies from the registering browser.
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?next=%2Fme&token_hash=${link.properties.hashed_token}&type=email`);
  await page.waitForURL(`**/u/${username}`);
  await expect(page.getByTestId("profile-name")).toHaveText(username);
});

test("register: a mail-server failure shows a clear message, not a hang or raw error", async ({ page }) => {
  await page.goto("/login");
  const form = page.getByTestId("register-form");
  await form.getByLabel("Username").fill(`pwmail_${run}`.slice(0, 20));
  await expect(form.getByTestId("username-status")).toHaveText("Available");
  await form.getByLabel("Email", { exact: true }).fill(`mail-${run}@vcl-e2e.test`);
  await form.getByLabel("Confirm email").fill(`mail-${run}@vcl-e2e.test`);
  await form.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await form.getByLabel("Confirm password").fill(PASSWORD);
  await form.getByTestId("age-confirm").check();
  // What Supabase returned when the SMTP port was wrong.
  await page.route("**/auth/v1/signup**", (route) => route.fulfill({ status: 504, body: "upstream request timeout" }));
  await form.getByTestId("register").click();
  await expect(form.getByTestId("register-error")).toHaveText("We couldn't send the confirmation email just now. Try again in a minute.");
  await expect(form.getByTestId("register")).toBeEnabled();
});

test("sign in with email + password; username from registration is already set", async ({ page }) => {
  const username = `pwuser_${run}`.slice(0, 20);
  const { email } = await account("signin", { username });
  await signIn(page, email);
  await page.waitForURL("**/ranked");
  await expect(page.getByTestId("me")).toHaveText(username);
});

test("sign-in errors: wrong password, unconfirmed email", async ({ page }) => {
  const { email } = await account("errs", { username: `pwerr_${run}`.slice(0, 20) });
  await signIn(page, email, "wrong-password-9");
  await expect(page.getByTestId("signin-error")).toHaveText("Wrong email or password.");

  const pending = await account("pending", { confirmed: false });
  await signIn(page, pending.email);
  await expect(page.getByTestId("signin-error")).toContainText("Confirm your email first");
  await expect(page.getByRole("button", { name: "Resend confirmation email" })).toBeVisible();
});

test("username taken during sign-up: the account works and asks for a username", async ({ page }) => {
  const dupe = `pwdupe_${run}`.slice(0, 20);
  await account("first", { username: dupe });
  const { email, id } = await account("second", { username: dupe.toUpperCase() });
  const { data: p } = await admin.from("profiles").select("username").eq("id", id).single();
  expect(p?.username).toBeNull();
  await signIn(page, email);
  await page.waitForURL(/\/onboarding/);
});

test("forgot password: reset link → new password → sign in with it", async ({ page }) => {
  test.setTimeout(60_000); // three sign-ins plus a password change; slow under full-suite load
  const { email } = await account("reset", { username: `pwreset_${run}`.slice(0, 20) });
  await page.goto("/login");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByTestId("forgot-form")).toBeVisible();

  // Follow the recovery link (generated by the admin API instead of read from an inbox).
  const { data: link, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error) throw error;
  await page.goto(`/auth/confirm?token_hash=${link.properties.hashed_token}&type=recovery&next=/reset-password`);
  await page.waitForURL("**/reset-password");
  const newPassword = "brand-new-pass-2";
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL("**/ranked");

  await page.context().clearCookies();
  await signIn(page, email, PASSWORD);
  await expect(page.getByTestId("signin-error")).toHaveText("Wrong email or password.");
  await signIn(page, email, newPassword);
  await page.waitForURL("**/ranked");
});

test("settings: a passwordless account (like Google sign-up) can set a password and then use it", async ({ page }) => {
  test.setTimeout(60_000); // CLI calls (makePasswordless) plus full sign-in flows
  // No stored password: the same situation as a Google-only account.
  const email = `e2e-pw-${run}-nopw@vcl-e2e.test`;
  const username = `pwnopw_${run}`.slice(0, 20);
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { username } });
  if (error) throw error;
  created.push(data.user.id);
  makePasswordless(data.user.id);
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/settings`);
  await page.waitForURL("**/settings");

  await expect(page.getByTestId("password-heading")).toHaveText("Set a password");
  const form = page.getByTestId("password-form");
  await expect(form.getByTestId("password-submit")).toHaveText("Set password");
  await form.getByLabel("New password", { exact: true }).fill("set-later-pass-3");
  await form.getByLabel("Confirm new password").fill("set-later-pass-4");
  await form.getByRole("button").click();
  await expect(form.getByTestId("password-error")).toHaveText("Passwords don't match.");
  await form.getByLabel("Confirm new password").fill("set-later-pass-3");
  await form.getByRole("button").click();
  await expect(page.getByTestId("password-saved")).toContainText(email);
  await expect(page.getByTestId("password-heading")).toHaveText("Change password");

  await page.context().clearCookies();
  await signIn(page, email, "set-later-pass-3");
  await page.waitForURL("**/ranked");
  await expect(page.getByTestId("me")).toHaveText(username);
});

test("onboarding: an account without a password gets an optional set-password step (skip or set)", async ({ browser }) => {
  test.setTimeout(90_000); // CLI calls (makePasswordless) plus full sign-in flows
  for (const choice of ["skip", "set"] as const) {
    // No password and no username: what a brand-new Google sign-up looks like.
    const email = `e2e-pw-${run}-onb${choice}@vcl-e2e.test`;
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    created.push(data.user.id);
    makePasswordless(data.user.id);
    const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/me`);
    await page.waitForURL(/\/onboarding\?next=/);
    const username = `pwonb${choice}_${run}`.slice(0, 20);
    await page.getByPlaceholder("username").fill(username);
    await page.getByTestId("age-confirm").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL(/\/onboarding\/password\?next=/);

    if (choice === "skip") {
      await page.getByTestId("skip-password").click();
    } else {
      await page.getByLabel("New password", { exact: true }).fill("onboard-pass-5");
      await page.getByLabel("Confirm new password").fill("onboard-pass-5");
      await page.getByTestId("password-submit").click();
    }
    await page.waitForURL(`**/u/${username}`);

    // Settings now reflects whether a password exists.
    await page.goto("/settings");
    await expect(page.getByTestId("password-heading")).toHaveText(choice === "set" ? "Change password" : "Set a password");
    await page.context().close();
  }
});

test("onboarding: accounts that already have a password skip the password step", async ({ page }) => {
  const { email } = await account("haspw"); // has a password, no username
  await signIn(page, email);
  await page.waitForURL(/\/onboarding\?next=/);
  const username = `pwhas_${run}`.slice(0, 20);
  await page.getByPlaceholder("username").fill(username);
  await page.getByTestId("age-confirm").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/ranked");
});
