// Solve pages fit the window: the cube, the timer and the controls under it are all visible
// without scrolling, on a laptop screen at normal zoom and on a short window.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
let userId = "";
let tokenHash = "";

const VIEWPORTS = [
  { width: 1440, height: 800 }, // 13" laptop, browser chrome taken off
  { width: 1280, height: 640 }, // short window
];

/** Every element is entirely inside the viewport with the page scrolled to the top. */
async function expectAllVisible(page: Page, testIds: string[]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const vh = page.viewportSize()!.height;
  for (const id of testIds) {
    const el = page.getByTestId(id).first();
    await expect(el).toBeVisible();
    const box = (await el.boundingBox())!;
    expect(box.y, `${id} top`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${id} bottom (viewport ${vh})`).toBeLessThanOrEqual(vh);
  }
  const cube = (await page.getByRole("img", { name: "Cube" }).or(page.getByLabel("Cube", { exact: true })).first().boundingBox())!;
  expect(cube.width, "cube size").toBeGreaterThan(260);
}

async function signedIn(browser: Browser, viewport: { width: number; height: number }, next: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport })).newPage();
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: `e2e-layout-${run}@vcl-e2e.test` });
  tokenHash = link!.properties!.hashed_token;
  await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=magiclink&next=${next}`);
  await page.waitForURL(`**${next}`);
  return page;
}

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({ email: `e2e-layout-${run}@vcl-e2e.test`, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  await admin.from("profiles").update({ username: `lay_${run}`.slice(0, 20), rating: 5000 }).eq("id", userId);
});

test.afterAll(async () => {
  if (!userId) return;
  const { data: ms } = await admin.from("matches").select("id, player_a, player_b").or(`player_a.eq.${userId},player_b.eq.${userId}`);
  const ids = (ms ?? []).filter((m) => [m.player_a, m.player_b].every((p) => p === null || p === userId)).map((m) => m.id);
  if (ids.length) await admin.from("matches").delete().in("id", ids);
  const { data: rp } = await admin.from("room_players").select("room_id").eq("user_id", userId);
  if (rp?.length) await admin.from("rooms").delete().in("id", rp.map((r) => r.room_id));
  await admin.auth.admin.deleteUser(userId);
});

for (const viewport of VIEWPORTS) {
  test(`${viewport.width}x${viewport.height}: solo, trainer and cross trainer fit`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    await page.goto("/solo");
    await expectAllVisible(page, ["timer", "phase", "solo-hints"]);
    await page.goto("/trainer/oll/drill?cases=OLL-27");
    await expectAllVisible(page, ["drill-case", "timer", "drill-hint"]);
    await page.goto("/trainer/cross");
    await expectAllVisible(page, ["scramble", "timer", "cross-hint"]);
  });

  test(`${viewport.width}x${viewport.height}: ranked Start, Daily Start and the room's Ready fit`, async ({ browser }) => {
    const page = await signedIn(browser, viewport, "/ranked");
    await page.getByTestId("play-ranked").click();
    await page.waitForURL(/\/ranked\/m\//);
    await expectAllVisible(page, ["start", "start-note"]);
    await page.goto("/daily/scramble");
    await expectAllVisible(page, ["daily-start", "start-note"]);
    await page.goto("/ranked");
    await page.getByTestId("create-room").click();
    await page.waitForURL(/\/r\/[A-Z0-9]{6}$/);
    await expectAllVisible(page, ["room-phase", "ready"]);
  });
}

test("the cube is the same size and in the same place on every solve page", async ({ browser }) => {
  const page = await signedIn(browser, VIEWPORTS[0], "/solo");
  const cube = async () => {
    await page.waitForTimeout(400); // the stage sizes itself after hydration
    const b = (await page.getByLabel("Cube", { exact: true }).boundingBox())!;
    return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y), size: Math.round(b.width) };
  };
  await page.waitForFunction(() => window.__vcl !== undefined);
  const solo = await cube();
  const pages: [string, () => Promise<void>][] = [
    ["ranked", async () => {
      await page.goto("/ranked");
      await page.getByTestId("play-ranked").click();
      await page.waitForURL(/\/ranked\/m\//);
      await expect(page.getByTestId("start")).toBeVisible();
    }],
    ["daily scramble", async () => { await page.goto("/daily/scramble"); await expect(page.getByTestId("daily-start")).toBeVisible(); }],
    ["daily comp", async () => { await page.goto("/daily/comp"); await expect(page.getByTestId("daily-start")).toBeVisible(); }],
    ["room", async () => {
      await page.goto("/ranked");
      await page.getByTestId("create-room").click();
      await page.waitForURL(/\/r\/[A-Z0-9]{6}$/);
      await expect(page.getByTestId("ready")).toBeVisible();
    }],
    ["drill", async () => { await page.goto("/trainer/oll/drill?cases=OLL-27"); await expect(page.getByTestId("drill-hint")).toBeVisible(); }],
    ["cross", async () => { await page.goto("/trainer/cross"); await expect(page.getByTestId("cross-hint")).toBeVisible(); }],
  ];
  for (const [name, open] of pages) {
    await open();
    const c = await cube();
    expect(Math.abs(c.size - solo.size), `${name} cube size ${c.size} vs solo ${solo.size}`).toBeLessThanOrEqual(2);
    expect(Math.abs(c.y - solo.y), `${name} cube top ${c.y} vs solo ${solo.y}`).toBeLessThanOrEqual(2);
  }
});

test("no scrolling while solving: the page is locked during inspection", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: VIEWPORTS[1] })).newPage();
  await page.goto("/solo");
  await page.waitForFunction(() => window.__vcl !== undefined);
  await page.keyboard.press("Space");
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "inspecting");
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("phase")).toHaveAttribute("data-phase", "idle");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe("hidden");
});
