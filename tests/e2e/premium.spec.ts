// Phase 10: Premium against the Stripe sandbox. Checkout hands out a Stripe URL; a real test
// subscription plus a signed webhook switches Premium on (badge, "you're a Supporter"); cancelling
// switches it off; deleting an account cancels its subscription. Every finished solve gets an
// analysis row, and the backfill fills gaps. Needs sandbox keys in .env.local (skipped
// otherwise, and never against a live key). Throwaway players and Stripe customers, deleted
// afterwards.
import { type Browser, type Page, expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { inverseOf } from "./helpers";

test.describe.configure({ mode: "serial" });
const KEY = process.env.STRIPE_SECRET_KEY ?? "";
test.skip(!KEY.startsWith("sk_test_") || !process.env.STRIPE_WEBHOOK_SECRET, "needs Stripe sandbox keys");

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stripe = new Stripe(KEY || "sk_test_unset");
const run = Date.now().toString(36);
const users: string[] = [];
const customers: string[] = [];
let page: Page;
let me = { id: "", username: "" };

async function player(browser: Browser, tag: string): Promise<{ page: Page; id: string; username: string }> {
  const email = `e2e-prem-${tag}-${run}@vcl-e2e.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const username = `pr${tag}_${run}`.slice(0, 20);
  await admin.from("profiles").update({ username }).eq("id", data.user.id);
  const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const p = await (await browser.newContext()).newPage();
  await p.goto(`/auth/confirm?token_hash=${link!.properties!.hashed_token}&type=magiclink&next=/premium`);
  await p.waitForURL("**/premium");
  return { page: p, id: data.user.id, username };
}

/** A paid sandbox subscription for a player's Stripe customer (what Checkout would create). */
async function subscribe(customer: string, userId: string) {
  const pm = await stripe.paymentMethods.attach("pm_card_visa", { customer });
  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: pm.id } });
  const [price] = (await stripe.prices.list({ lookup_keys: ["premium_monthly"], active: true })).data;
  return stripe.subscriptions.create({ customer, items: [{ price: price.id }], metadata: { user_id: userId } });
}

/** Deliver an event to the app the way Stripe does: JSON body + stripe-signature header. */
async function deliver(type: string, object: unknown, secret = process.env.STRIPE_WEBHOOK_SECRET!) {
  const payload = JSON.stringify({ id: `evt_${run}_${Math.random().toString(36).slice(2)}`, object: "event", type, data: { object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return page.request.post("/api/stripe/webhook", { data: payload, headers: { "stripe-signature": signature, "content-type": "application/json" } });
}

const premiumUntil = async (id: string) => (await admin.from("profiles").select("premium_until").eq("id", id).single()).data?.premium_until;

test.beforeAll(async ({ browser }) => {
  const p = await player(browser, "a");
  page = p.page;
  me = { id: p.id, username: p.username };
});

test.afterAll(async () => {
  for (const c of customers) await stripe.customers.del(c).catch(() => undefined); // cancels their subscriptions
  for (const id of users) {
    await admin.from("solves").delete().eq("user_id", id);
    await admin.auth.admin.deleteUser(id);
  }
});

test("a free player sees the plans; checkout hands out a Stripe URL and stores the customer", async () => {
  await expect(page.getByTestId("premium")).toHaveAttribute("data-state", "free");
  await expect(page.getByTestId("subscribe-monthly")).toBeVisible();
  await expect(page.getByTestId("premium-plans")).toContainText("$2.99");
  await expect(page.getByTestId("premium-plans")).toContainText("$19.99");
  const res = await page.request.post("/api/billing/checkout", { data: { plan: "yearly" } });
  expect(res.status()).toBe(200);
  expect((await res.json()).url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
  const { data: billing } = await admin.from("billing").select("stripe_customer_id").eq("user_id", me.id).single();
  expect(billing?.stripe_customer_id).toMatch(/^cus_/);
  customers.push(billing!.stripe_customer_id!);
  // The same customer next time.
  await page.request.post("/api/billing/checkout", { data: { plan: "monthly" } });
  expect((await admin.from("billing").select("stripe_customer_id").eq("user_id", me.id).single()).data?.stripe_customer_id).toBe(customers[0]);
});

test("webhooks: a forged signature is refused; a paid subscription switches Premium on", async () => {
  const forged = await deliver("customer.subscription.created", { id: "sub_forged" }, "whsec_not_the_real_secret");
  expect(forged.status()).toBe(400);
  expect(await premiumUntil(me.id)).toBeNull();

  const sub = await subscribe(customers[0], me.id);
  expect(sub.status).toBe("active");
  const res = await deliver("customer.subscription.created", { id: sub.id });
  expect(res.status()).toBe(200);
  // Premium until the period end plus 3 days' grace.
  const until = new Date((await premiumUntil(me.id))!).getTime();
  const periodEnd = sub.items.data[0].current_period_end * 1000;
  expect(Math.abs(until - (periodEnd + 3 * 86_400_000))).toBeLessThan(2000);

  await page.goto("/premium");
  await expect(page.getByTestId("premium")).toHaveAttribute("data-state", "premium");
  await expect(page.getByTestId("premium-active")).toContainText("You're a Supporter");
  await page.goto(`/u/${me.username}`);
  await expect(page.getByTestId("supporter-badge")).toBeVisible();
  // Settings has Manage subscription too.
  await page.goto("/settings");
  await expect(page.getByTestId("settings-manage")).toBeVisible();
  // Already premium: no second checkout.
  expect((await page.request.post("/api/billing/checkout", { data: { plan: "monthly" } })).status()).toBe(409);
  // The portal opens for a subscriber.
  const portal = await page.request.post("/api/billing/portal");
  expect(portal.status()).toBe(200);
  expect((await portal.json()).url).toMatch(/^https:\/\/billing\.stripe\.com\//);
});

test("cancelling ends Premium (an invoice event for it is handled the same way)", async () => {
  const { data: billing } = await admin.from("billing").select("stripe_subscription_id").eq("user_id", me.id).single();
  const sub = await stripe.subscriptions.cancel(billing!.stripe_subscription_id!);
  expect(sub.status).toBe("canceled");
  expect((await deliver("customer.subscription.deleted", { id: sub.id })).status()).toBe(200);
  // premium_until = now() on the database's clock, which can run a little ahead of this machine's.
  expect(new Date((await premiumUntil(me.id))!).getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
  // A later, unrelated event type is ignored without error.
  expect((await (await deliver("customer.created", { id: customers[0] })).json()).ignored).toBe("customer.created");
  await page.goto("/premium");
  await expect(page.getByTestId("premium")).toHaveAttribute("data-state", "free");
  await page.goto(`/u/${me.username}`);
  await expect(page.getByTestId("profile-name")).toHaveText(me.username);
  await expect(page.getByTestId("supporter-badge")).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.getByTestId("settings-premium")).toContainText("See Premium");
});

test("coming back from Checkout shows Premium at once, with no webhook at all", async () => {
  // Paid in Stripe, but the webhook never arrives (e.g. nothing forwarding events locally).
  const sub = await subscribe(customers[0], me.id);
  // premium_until = now() on the database's clock, which can run a little ahead of this machine's.
  expect(new Date((await premiumUntil(me.id))!).getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
  await page.goto("/premium?checkout=success");
  await expect(page.getByTestId("premium")).toHaveAttribute("data-state", "premium");
  expect(new Date((await premiumUntil(me.id))!).getTime()).toBeGreaterThan(Date.now());
  // Cancelled in the portal and the webhook missed: the next visit catches that too.
  await stripe.subscriptions.cancel(sub.id);
  await page.goto("/premium");
  await expect(page.getByTestId("premium")).toHaveAttribute("data-state", "free");
});

test("deleting an account cancels its subscription in Stripe first", async ({ browser }) => {
  const b = await player(browser, "b");
  const res = await b.page.request.post("/api/billing/checkout", { data: { plan: "monthly" } });
  expect(res.status()).toBe(200);
  const { data: billing } = await admin.from("billing").select("stripe_customer_id").eq("user_id", b.id).single();
  customers.push(billing!.stripe_customer_id!);
  const sub = await subscribe(billing!.stripe_customer_id!, b.id);
  await deliver("customer.subscription.created", { id: sub.id });
  expect(new Date((await premiumUntil(b.id))!).getTime()).toBeGreaterThan(Date.now());

  const del = await b.page.request.post("/api/account/delete", { data: { confirm: b.username } });
  expect(del.status()).toBe(200);
  expect((await stripe.subscriptions.retrieve(sub.id)).status).toBe("canceled");
  expect((await admin.from("profiles").select("id").eq("id", b.id).maybeSingle()).data).toBeNull();
});

test("every finished solve is analyzed on submit; the backfill catches solves without one", async () => {
  const { scramble, token } = await (await page.request.get("/api/solo/scramble")).json();
  const moves = inverseOf(scramble).map((m, i) => ({ m, t: i * 150 })); // logs start at t=0
  await new Promise((r) => setTimeout(r, moves[moves.length - 1].t + 50)); // can't finish faster than the clock
  const res = await page.request.post("/api/solo/submit", { data: { scramble, token, moves, inspection_ms: 0 } });
  expect(res.status(), await res.text()).toBe(200);
  const { solve } = await res.json();
  await expect.poll(async () => (await admin.from("solve_analysis").select("method, user_id").eq("solve_id", solve.id).maybeSingle()).data)
    .toEqual({ method: expect.stringMatching(/^(cfop|other)$/), user_id: me.id });

  // A solve stored without analysis (as before Phase 10): the admin backfill analyzes it.
  const { data: old } = await admin.from("solves").insert({
    user_id: me.id, scramble, mode: "solo", time_ms: 9000, qtm: moves.length, moves,
  }).select("id").single();
  const forbidden = await page.request.post("/api/admin/analysis/backfill", { data: {} });
  expect(forbidden.status()).toBe(403); // players can't run it
  const back = await page.request.post("/api/admin/analysis/backfill", {
    data: { limit: 2000 }, headers: { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  expect(back.status(), await back.text()).toBe(200);
  expect((await admin.from("solve_analysis").select("solve_id").eq("solve_id", old!.id).maybeSingle()).data).not.toBeNull();
});

test("signed out and guests can't subscribe", async ({ browser }) => {
  const anon = await (await browser.newContext()).newPage();
  await anon.goto("/premium");
  await expect(anon.getByTestId("premium")).toHaveAttribute("data-state", "signed-out");
  await expect(anon.getByTestId("subscribe-monthly")).toHaveCount(0);
  expect((await anon.request.post("/api/billing/checkout", { data: { plan: "monthly" } })).status()).toBe(401);
});
