// Create (or update) VirtualCubeLeague Premium in Stripe: the product, a monthly and a yearly
// price found by lookup key (src/lib/billing/plans.ts), and a Customer Portal configuration.
// Idempotent: re-running keeps what's there, and a changed amount makes a new price that takes
// over the lookup key.
//   pnpm stripe:setup            → the sandbox key in .env.local (sk_test_…)
//   ... --live                   → required for a live key (sk_live_…), at launch
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
if (!key.startsWith("sk_test_") && !process.argv.includes("--live")) {
  console.error("refusing: not a test key. Pass --live to set up a live account on purpose.");
  process.exit(1);
}
const stripe = new Stripe(key);

// Keep in step with src/lib/billing/plans.ts.
const PLANS = [
  { lookup_key: "premium_monthly", unit_amount: 299, interval: "month", nickname: "Premium monthly" },
  { lookup_key: "premium_yearly", unit_amount: 1999, interval: "year", nickname: "Premium yearly" },
];

// The product: the one the current prices belong to, else one tagged vcl=premium (a plain list,
// not search: search lags behind new products), else a new one.
async function findProduct() {
  const price = (await stripe.prices.list({ lookup_keys: PLANS.map((p) => p.lookup_key), active: true, limit: 1 })).data[0];
  if (price) return stripe.products.retrieve(typeof price.product === "string" ? price.product : price.product.id);
  for await (const p of stripe.products.list({ active: true, limit: 100 })) if (p.metadata?.vcl === "premium") return p;
  return null;
}
const product = (await findProduct()) ?? (await stripe.products.create({
  name: "VirtualCubeLeague Premium",
  description: "Supporter badge, CFOP breakdowns, move log view and smart trainer mode.",
  metadata: { vcl: "premium" },
}));
console.log(`product ${product.id}`);

for (const p of PLANS) {
  const existing = (await stripe.prices.list({ lookup_keys: [p.lookup_key], active: true, limit: 1 })).data[0];
  if (existing && existing.unit_amount === p.unit_amount && existing.recurring?.interval === p.interval && existing.currency === "usd") {
    console.log(`${p.lookup_key}: ${existing.id} ($${(p.unit_amount / 100).toFixed(2)}/${p.interval}) already set`);
    continue;
  }
  const price = await stripe.prices.create({
    product: product.id, currency: "usd", unit_amount: p.unit_amount, recurring: { interval: p.interval },
    lookup_key: p.lookup_key, transfer_lookup_key: true, nickname: p.nickname,
  });
  console.log(`${p.lookup_key}: ${price.id} ($${(p.unit_amount / 100).toFixed(2)}/${p.interval}) created`);
}

// Customer Portal: cancel (at period end), switch plan, update card, see invoices.
const prices = (await stripe.prices.list({ lookup_keys: PLANS.map((p) => p.lookup_key), active: true })).data.map((p) => p.id);
const portal = {
  business_profile: { headline: "Manage your VirtualCubeLeague Premium" },
  features: {
    customer_update: { enabled: true, allowed_updates: ["email"] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: {
      enabled: true, default_allowed_updates: ["price"], proration_behavior: "create_prorations",
      products: [{ product: product.id, prices }],
    },
  },
  metadata: { vcl: "premium" },
};
const configs = await stripe.billingPortal.configurations.list({ active: true, limit: 20 });
const mine = configs.data.find((c) => c.metadata?.vcl === "premium");
if (mine) {
  await stripe.billingPortal.configurations.update(mine.id, { business_profile: portal.business_profile, features: portal.features });
  console.log(`portal configuration ${mine.id} updated`);
} else {
  console.log(`portal configuration ${(await stripe.billingPortal.configurations.create(portal)).id} created`);
}
