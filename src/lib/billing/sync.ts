// Store a subscription's current state and flip premium (billing_sync in supabase/schema.sql).
import "server-only";
import type Stripe from "stripe";
import type { createAdminClient } from "@/lib/supabase/admin";
import { subscriptionState } from "./events";
import { stripe } from "./stripe";

type Admin = ReturnType<typeof createAdminClient>;

/** The player a subscription belongs to: its metadata, else the customer we stored at checkout. */
async function ownerOf(admin: Admin, userId: string | null, customer: string): Promise<string | null> {
  if (userId) return userId;
  const { data } = await admin.from("billing").select("user_id").eq("stripe_customer_id", customer).maybeSingle();
  return data?.user_id ?? null;
}

/**
 * Ask Stripe for a player's latest subscription and store it. /premium does this on every
 * visit, so coming back from Checkout shows Premium at once, even before (or without) the
 * webhook. The customer id comes from our billing table, never from the request.
 */
export async function syncCustomer(admin: Admin, userId: string): Promise<void> {
  const { data: billing } = await admin.from("billing").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (!billing?.stripe_customer_id) return;
  const { data: subs } = await stripe().subscriptions.list({ customer: billing.stripe_customer_id, status: "all", limit: 1 });
  if (subs[0]) await syncSubscription(admin, subs[0]);
}

/** Returns the new premium_until, or null when the subscription isn't ours. */
export async function syncSubscription(admin: Admin, sub: Stripe.Subscription): Promise<string | null> {
  const s = subscriptionState(sub);
  const user = await ownerOf(admin, s.userId, s.customer);
  if (!user) {
    console.warn("stripe subscription with no player", { subscription: s.subscription, customer: s.customer });
    return null;
  }
  const { data, error } = await admin.rpc("billing_sync", {
    p_user: user, p_customer: s.customer, p_subscription: s.subscription, p_status: s.status, p_period_end: s.periodEnd as string,
  });
  if (error) throw new Error(`billing_sync failed: ${error.message}`);
  console.info("premium synced", { user, status: s.status, premium_until: data });
  return data;
}
