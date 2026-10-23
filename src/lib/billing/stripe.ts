// Stripe on the server. Premium is switched on only where STRIPE_SECRET_KEY is set (local dev
// and previews: sandbox keys; production: live keys, once payments launch). Without it the
// /premium page says "coming soon" and the billing routes answer 503.
import "server-only";
import Stripe from "stripe";
import { PLANS, type Plan } from "./plans";

export const premiumEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);

let client: Stripe | null = null;
export function stripe(): Stripe {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

export interface PlanPrice {
  plan: Plan;
  id: string;
  cents: number;
}

let prices: Promise<Record<Plan, PlanPrice | null>> | null = null;
/** The active price for each plan, by lookup key (cached per server instance). */
export function planPrices(): Promise<Record<Plan, PlanPrice | null>> {
  prices ??= stripe()
    .prices.list({ lookup_keys: Object.values(PLANS).map((p) => p.lookupKey), active: true, limit: 10 })
    .then((r) => {
      const find = (plan: Plan) => {
        const p = r.data.find((x) => x.lookup_key === PLANS[plan].lookupKey);
        return p ? { plan, id: p.id, cents: p.unit_amount ?? PLANS[plan].cents } : null;
      };
      return { monthly: find("monthly"), yearly: find("yearly") };
    })
    .catch((e) => {
      prices = null; // retry next time
      throw e;
    });
  return prices;
}

let portalConfig: Promise<string | undefined> | null = null;
/** The Customer Portal configuration made by scripts/stripe-setup.mjs (else Stripe's default). */
export function portalConfiguration(): Promise<string | undefined> {
  portalConfig ??= stripe()
    .billingPortal.configurations.list({ active: true, limit: 20 })
    .then((r) => r.data.find((c) => c.metadata?.vcl === "premium")?.id)
    .catch(() => undefined);
  return portalConfig;
}
