// Theme switch: Dark by default (whatever the device prefers), Light, or System;
// remembered per browser and synced to the account.
import { type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const created: string[] = [];
test.afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
});

const theme = (page: Page) => page.locator("html").getAttribute("data-theme");
const bg = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("dark by default even on a light-mode device; toggle to light sticks across reloads", async ({ browser }) => {
  const page = await (await browser.newContext({ colorScheme: "light" })).newPage();
  await page.goto("/");
  expect(await theme(page)).toBe("dark");
  expect(await bg(page)).toBe("rgb(38, 38, 36)"); // --bg dark #262624

  await page.getByTestId("theme-toggle").click(); // dark → light
  expect(await theme(page)).toBe("light");
  expect(await bg(page)).toBe("rgb(250, 249, 245)"); // --bg light #faf9f5
  await page.reload();
  expect(await theme(page)).toBe("light");
});

test("System follows the device setting", async ({ browser }) => {
  for (const scheme of ["dark", "light"] as const) {
    const page = await (await browser.newContext({ colorScheme: scheme })).newPage();
    await page.goto("/settings");
    await page.getByTestId("theme-system").click();
    expect(await theme(page)).toBe(scheme);
    await expect(page.getByTestId("theme-system")).toHaveAttribute("aria-checked", "true");
    await page.context().close();
  }
});

test("a signed-in choice follows the account to another browser", async ({ browser }) => {
  const email = `e2e-theme-${Date.now().toString(36)}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { username: `theme_${Date.now().toString(36)}`.slice(0, 20) } });
  if (error) throw error;
  created.push(data.user.id);
  const signIn = async () => {
    const page = await (await browser.newContext()).newPage();
    const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/settings`);
    await page.waitForURL("**/settings");
    return page;
  };

  const first = await signIn();
  expect(await theme(first)).toBe("dark");
  await first.getByTestId("theme-light").click();
  await expect.poll(async () => {
    const { data: p } = await admin.from("profiles").select("settings").eq("id", data.user.id).single();
    return (p?.settings as { theme?: string } | null)?.theme;
  }).toBe("light");

  const second = await signIn(); // fresh browser: starts dark, picks up the account's light
  await expect.poll(() => theme(second)).toBe("light");
});
