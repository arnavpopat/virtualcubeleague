// Stripe webhook events → the subscription they're about, and a subscription → what we store
// (billing_sync). Pure, so they're unit-tested without Stripe.
import type Stripe from "stripe";

/** The subscription an event concerns, or null for events we don't act on. */
export function subscriptionIdOf(event: Stripe.Event): string | null {
  const idOf = (v: string | { id: string } | null | undefined) => (v == null ? null : typeof v === "string" ? v : v.id);
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      return s.mode === "subscription" ? idOf(s.subscription) : null;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return event.data.object.id;
    case "invoice.paid":
    case "invoice.payment_failed":
      return idOf(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
}

export interface SubscriptionState {
  userId: string | null;
  customer: string;
  subscription: string;
  status: string;
  /** End of the paid period (the latest of the items'), ISO. */
  periodEnd: string | null;
}

export function subscriptionState(sub: Stripe.Subscription): SubscriptionState {
  const ends = sub.items.data.map((i) => i.current_period_end).filter((t) => typeof t === "number");
  return {
    userId: sub.metadata?.user_id || null,
    customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    subscription: sub.id,
    status: sub.status,
    periodEnd: ends.length ? new Date(Math.max(...ends) * 1000).toISOString() : null,
  };
}
