// Premium plans (new_docs/SPEC_2.md § 4.1). Prices live in Stripe, found by lookup key
// (scripts/stripe-setup.mjs creates them); the amounts here are only shown when Stripe isn't
// configured (the page then says "coming soon").
export type Plan = "monthly" | "yearly";

export const PLANS: Record<Plan, { lookupKey: string; label: string; cents: number; per: string }> = {
  monthly: { lookupKey: "premium_monthly", label: "Monthly", cents: 299, per: "month" },
  yearly: { lookupKey: "premium_yearly", label: "Yearly", cents: 1999, per: "year" },
};

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
