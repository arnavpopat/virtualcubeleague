// Phase 17: Weekly Comp "Coming soon" with Notify me (profiles.settings.notify_weekly).
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const users: string[] = [];
test.afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

const settingsOf = async (id: string) =>
  ((await admin.from("profiles").select("settings").eq("id", id).single()).data?.settings ?? {}) as Record<string, unknown>;

test("logged out: the plan and a sign-in prompt; linked from Daily", async ({ page }) => {
  await page.goto("/daily");
  await expect(page.getByRole("link", { name: "Weekly Comp and Live Final" })).toHaveAttribute("href", "/weekly");
  await page.goto("/weekly");
  await expect(page.getByTestId("weekly")).toContainText("Coming soon");
  await expect(page.getByTestId("weekly")).toContainText("Live Final");
  await expect(page.getByTestId("notify-weekly-signin")).toBeVisible();
});

test("Notify me is saved to the account, and changing the theme keeps it", async ({ page }) => {
  const email = `e2e-weekly-${Date.now().toString(36)}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  await admin.from("profiles").update({ username: `wk_${Date.now().toString(36)}`.slice(0, 20) }).eq("id", data.user.id);
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/weekly`);
  await page.waitForURL("**/weekly");

  const toggle = page.getByTestId("notify-weekly");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await settingsOf(data.user.id)).notify_weekly).toBe(true);

  // Other settings writers merge rather than replace: the theme switch keeps notify_weekly.
  await page.getByTestId("theme-toggle").click();
  await expect.poll(async () => (await settingsOf(data.user.id)).theme).toBe("light");
  expect((await settingsOf(data.user.id)).notify_weekly).toBe(true);

  await page.reload();
  await expect(page.getByTestId("notify-weekly")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("notify-weekly").click();
  await expect.poll(async () => (await settingsOf(data.user.id)).notify_weekly).toBe(false);
});
