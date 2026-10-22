// Phase 6 done-criteria: a link sent to a friend produces a complete live race.
// Real Supabase Realtime (private channels) on the dev project. The host is a
// throwaway email user; the friend joins as a guest (anonymous auth) via the
// link. Everything created is deleted afterwards.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf, keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const hosts: string[] = [];
// The host types with no delay; the guest must lose even when a loaded machine slows the
// host's keystrokes (seen: host 2.05s vs guest 1.82s at 40ms/key).
const GUEST_KEY_DELAY_MS = 150;

async function host(browser: Browser, tag: string): Promise<Page> {
  const email = `e2e-live-${run}-${tag}@vcl-e2e.test`;
  const { data: u, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  hosts.push(u.user.id);
  await admin.from("profiles").update({ username: `live${tag}_${run}`.slice(0, 20) }).eq("id", u.user.id);
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (le) throw le;
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/ranked`);
  await expect(page.getByTestId("create-room")).toBeEnabled();
  return page;
}

/** Host creates a room and sets `format` in it; a guest opens the link. Returns both pages and the code. */
async function room(browser: Browser, tag: string, format: "single" | "bo3") {
  const h = await host(browser, tag);
  await h.getByTestId("create-room").click();
  await h.waitForURL(/\/r\/[A-Z0-9]{6}$/);
  if (format !== "single") {
    await h.getByTestId("format").selectOption(format); // rooms start as a single solve
    await expect(h.getByTestId("format")).toHaveValue(format);
  }
  const code = h.url().split("/").pop()!;

  const g = await (await browser.newContext()).newPage();
  await g.goto(`/r/${code}`);
  await g.getByTestId("join-guest").click();
  for (const p of [h, g]) await expect(p.getByTestId("room-players").locator("li[data-status]")).toHaveCount(2);
  return { h, g, code };
}

async function readyUp(...pages: Page[]) {
  for (const p of pages) await p.getByTestId("ready").click();
  for (const p of pages) await expect(p.getByTestId("room-phase")).toHaveAttribute("data-phase", "inspecting", { timeout: 15_000 });
}

async function solve(page: Page, delayMs: number) {
  const scramble = (await page.getByTestId("scramble").textContent())!.trim();
  for (const key of keysFor(inverseOf(scramble))) await page.keyboard.press(key, { delay: delayMs });
}

test.afterAll(async () => {
  // Rooms these hosts were in (incl. rematch rooms), then the anonymous guests from them.
  const { data: rp } = await admin.from("room_players").select("room_id").in("user_id", hosts);
  const roomIds = [...new Set((rp ?? []).map((r) => r.room_id))];
  const { data: members } = roomIds.length ? await admin.from("room_players").select("user_id").in("room_id", roomIds) : { data: [] };
  const guests = [...new Set((members ?? []).map((m) => m.user_id))].filter((id) => !hosts.includes(id));
  if (roomIds.length) await admin.from("rooms").delete().in("id", roomIds); // cascades players, rounds, participants, solves
  for (const id of [...hosts, ...guests]) {
    const { data } = await admin.auth.admin.getUserById(id);
    if (hosts.includes(id) || data.user?.is_anonymous) await admin.auth.admin.deleteUser(id);
  }
});

test("single solve with a guest: synced start, hidden opponent time, result, replay, rematch", async ({ browser }) => {
  test.setTimeout(120_000);
  const { h, g, code } = await room(browser, "a", "single");

  await readyUp(h, g);
  // Same scramble for both, revealed at the same instant.
  expect((await h.getByTestId("scramble").textContent())!.trim()).toBe((await g.getByTestId("scramble").textContent())!.trim());

  await solve(h, 0);
  // Host is done; the guest is still racing and sees only "Finished" for the host: no time.
  const hostAsSeenByGuest = g.getByTestId("player-opponent");
  await expect(hostAsSeenByGuest).toHaveAttribute("data-status", "Finished");
  await expect(hostAsSeenByGuest).not.toContainText(/\d+\.\d\d/);
  await expect(h.getByTestId("player-opponent")).toHaveAttribute("data-status", "Solving…");

  await solve(g, GUEST_KEY_DELAY_MS);
  await expect(h.getByTestId("round-result")).toContainText("You won the match", { timeout: 15_000 });
  await expect(g.getByTestId("round-result")).toContainText("won the match");
  await expect(g.getByTestId("replay")).toHaveAttribute("data-state", "ended");
  await expect(g.getByTestId("scoreboard")).toBeVisible();

  // Rematch: both land in the same new room.
  await h.getByTestId("rematch").click();
  await h.waitForURL((u) => /\/r\/[A-Z0-9]{6}$/.test(u.pathname) && !u.pathname.endsWith(code));
  const next = h.url().split("/").pop()!;
  await g.waitForURL(`**/r/${next}`, { timeout: 15_000 });
  await expect(g.getByTestId("room")).toHaveAttribute("data-status", "lobby");
});

test("best of 3: winning two rounds ends the match", async ({ browser }) => {
  test.setTimeout(150_000);
  const { h, g } = await room(browser, "b", "bo3");
  for (let round = 1; round <= 2; round++) {
    await readyUp(h, g);
    await solve(h, 0);
    await solve(g, GUEST_KEY_DELAY_MS);
    await expect(h.getByTestId("round-result")).toContainText(round === 1 ? "Round 1: You won" : "You won the match", { timeout: 15_000 });
  }
  await expect(h.getByTestId("player-me")).toContainText("2");
  await expect(h.getByTestId("rematch")).toBeVisible();
});

test("a player who disconnects mid-round is DNF'd after the grace period", async ({ browser }) => {
  test.setTimeout(120_000);
  const { h, g } = await room(browser, "c", "single");
  await readyUp(h, g);
  await g.context().close(); // the guest vanishes: Presence drops, heartbeats stop
  await solve(h, 0);
  await expect(h.getByTestId("player-opponent")).toHaveAttribute("data-status", "Disconnected", { timeout: 15_000 });
  // ~30s grace, then the host's page asks the server, which checks the guest's heartbeat.
  await expect(h.getByTestId("round-result")).toContainText("You won the match", { timeout: 60_000 });
});
