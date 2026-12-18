// Phase 16: ghost matches. With nobody near your rating online, Find match reuses a
// resolved match's scramble: you see an instant, unrated result against that solve (the
// ghost) and its replay; if nobody claims your match in 24h it is rated against the ghost.
// Throwaway players rated GHOST_RATING (far from every other test), deleted afterwards.
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { inverseOf, keysFor } from "./helpers";

test.describe.configure({ mode: "serial" });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const run = Date.now().toString(36);
const users: string[] = [];
const matches: string[] = [];
const GHOST_RATING = 7000;

/** A scramble nobody has seen: random face turns, no face twice in a row. */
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

async function user(tag: string) {
  const email = `e2e-ghost-${run}-${tag}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const username = `gh${tag}_${run}`.slice(0, 20);
  await admin.from("profiles")
    .update({ username, rating: GHOST_RATING, rd: 80, rating_updated_at: new Date().toISOString() }).eq("id", data.user.id);
  return { id: data.user.id, email, username };
}

test.afterAll(async () => {
  const { data: ms } = await admin.from("matches").select("id")
    .or(users.map((u) => `player_a.eq.${u},player_b.eq.${u}`).join(","));
  const ids = [...new Set([...matches, ...(ms ?? []).map((m) => m.id)])];
  if (ids.length) {
    await admin.from("rating_history").delete().in("match_id", ids);
    await admin.from("matches").update({ ghost_solve_id: null }).in("id", ids);
    await admin.from("solves").delete().in("match_id", ids);
    await admin.from("matches").delete().in("id", ids);
  }
  for (const u of users) await admin.auth.admin.deleteUser(u);
});

test("ghost match: instant unrated result and replay, then rated vs the ghost after 24h", async ({ browser }) => {
  test.setTimeout(90_000);
  // Ghost material: gina beat gabe on a scramble, a resolved ranked match.
  const gina = await user("gina");
  const gabe = await user("gabe");
  const scramble = freshScramble();
  const solution = inverseOf(scramble);
  const ginaMoves = solution.map((m, i) => ({ m, t: Math.round(((i + 1) * 9000) / solution.length) }));
  const { data: m0, error } = await admin.from("matches").insert({
    scramble, player_a: gina.id, player_b: gabe.id, rating_a: GHOST_RATING, rating_b: GHOST_RATING,
    status: "resolved", winner: gina.id, resolved_at: new Date().toISOString(),
  }).select("id").single();
  if (error) throw error;
  matches.push(m0!.id);
  await admin.from("solves").insert([
    { match_id: m0!.id, user_id: gina.id, scramble, time_ms: 9000, qtm: solution.length, mode: "ranked", moves: ginaMoves },
    { match_id: m0!.id, user_id: gabe.id, scramble, time_ms: 9500, qtm: solution.length, mode: "ranked", moves: ginaMoves },
  ]);
  await admin.from("rating_history").insert([
    { user_id: gina.id, match_id: m0!.id, outcome: "win", rating_before: GHOST_RATING, rating_after: GHOST_RATING + 10, rd_after: 80 },
    { user_id: gabe.id, match_id: m0!.id, outcome: "loss", rating_before: GHOST_RATING, rating_after: GHOST_RATING - 10, rd_after: 80 },
  ]);

  // Hana finds a match: nobody is around, so she gets gina's (or gabe's) ghost.
  const hana = await user("hana");
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: hana.email });
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/ranked`);
  await page.getByTestId("play-ranked").click();
  await page.waitForURL(/\/ranked\/m\//);
  const matchId = page.url().split("/").pop()!;
  matches.push(matchId);
  await expect(page.getByTestId("ghost-result")).toHaveCount(0); // nothing about the ghost before solving
  await page.getByTestId("start").click();
  await expect(page.getByTestId("scramble")).toHaveText(scramble);
  for (const key of keysFor(solution)) await page.keyboard.press(key, { delay: 20 });

  // Instant, unrated result vs the ghost, with its replay.
  const card = page.getByTestId("ghost-result");
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card).toHaveAttribute("data-result", "win");
  await expect(page.getByTestId("play-another")).toBeInViewport({ ratio: 1 });
  await expect(card).toContainText(/Against gh(gina|gabe)_\w+'s ghost \(7000\): you won by/);
  await expect(page.getByTestId("ghost-note")).toContainText("No one has claimed your match yet");
  await expect(page.getByTestId("ghost-link")).toHaveAttribute("href", /^\/u\/gh(gina|gabe)_\w+$/);
  await expect(page.getByTestId("replay")).toBeVisible();
  // The page polls (router.refresh every 5s) while the match is open. A refresh mid-replay
  // must not reset the replay: it plays through to the end at real speed.
  await page.getByTestId("replay-play").click();
  await expect(page.getByTestId("replay")).toHaveAttribute("data-state", "playing");
  await page.waitForTimeout(6_000); // past one refresh, before the 9s ghost solve ends
  await expect(page.getByTestId("replay")).toHaveAttribute("data-state", "playing");
  await expect(page.getByTestId("replay")).toHaveAttribute("data-state", "ended", { timeout: 8_000 });
  await expect(page.getByTestId("replay-time-1")).toHaveText(/^9\.(00|50)$/);
  const { data: open } = await admin.from("matches").select("status").eq("id", matchId).single();
  expect(open!.status).toBe("open");

  // Ranked page lists it as a ghost match waiting for a rated result.
  await page.goto("/ranked");
  await expect(page.getByTestId("waiting")).toContainText(/vs gh(gina|gabe)_\w+'s ghost/);

  // 24h later, nobody claimed it: rated, one-sided, against the ghost.
  await admin.from("matches").update({ created_at: new Date(Date.now() - 25 * 3600_000).toISOString() }).eq("id", matchId);
  const { error: he } = await admin.rpc("housekeeping");
  if (he) throw he;
  await page.goto(`/ranked/m/${matchId}`);
  await expect(page.getByTestId("outcome")).toHaveText("You won");
  await expect(page.getByTestId("vs-ghost")).toContainText("rated against");
  await expect(page.getByTestId("rating-change")).toBeVisible();
  await expect(page.getByTestId("their-time")).toHaveText(/^9\.(00|50)$/);
  await expect(page.getByTestId("opponent-link")).toHaveAttribute("href", /^\/u\/gh(gina|gabe)_\w+$/);
  const { data: me } = await admin.from("profiles").select("rating").eq("id", hana.id).single();
  expect(me!.rating).toBeGreaterThan(GHOST_RATING);
  const { data: g } = await admin.from("profiles").select("rating").in("id", [gina.id, gabe.id]);
  expect(g!.every((p) => p.rating === GHOST_RATING)).toBe(true); // the ghost's player never moves

  await page.goto("/ranked");
  await expect(page.getByTestId("recent")).toContainText(/vs gh(gina|gabe)_\w+'s ghost/);
  const recent = page.getByTestId("recent").locator("li").first();
  await expect(recent.getByRole("link", { name: /^gh(gina|gabe)_\w+$/ })).toHaveAttribute("href", /^\/u\/gh(gina|gabe)_\w+$/);
  await expect(recent.getByTestId("recent-match")).toHaveAttribute("href", `/ranked/m/${matchId}`);
  await expect(recent.getByTestId("recent-match")).toHaveText("Watch replay");
});
