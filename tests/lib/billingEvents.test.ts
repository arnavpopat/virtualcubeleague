import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { subscriptionIdOf, subscriptionState } from "@/lib/billing/events";

const ev = (type: string, object: unknown) => ({ id: "evt_1", type, data: { object } }) as unknown as Stripe.Event;

describe("subscriptionIdOf", () => {
  it("checkout: the subscription it created (subscription mode only)", () => {
    expect(subscriptionIdOf(ev("checkout.session.completed", { mode: "subscription", subscription: "sub_1" }))).toBe("sub_1");
    expect(subscriptionIdOf(ev("checkout.session.completed", { mode: "subscription", subscription: { id: "sub_2" } }))).toBe("sub_2");
    expect(subscriptionIdOf(ev("checkout.session.completed", { mode: "payment", subscription: null }))).toBeNull();
  });
  it("subscription events: the subscription itself", () => {
    for (const t of ["created", "updated", "deleted", "paused", "resumed"]) {
      expect(subscriptionIdOf(ev(`customer.subscription.${t}`, { id: "sub_3" }))).toBe("sub_3");
    }
  });
  it("invoices: the subscription they bill, if any", () => {
    const inv = (sub: unknown) => ({ parent: { subscription_details: sub === undefined ? null : { subscription: sub } } });
    expect(subscriptionIdOf(ev("invoice.paid", inv("sub_4")))).toBe("sub_4");
    expect(subscriptionIdOf(ev("invoice.payment_failed", inv({ id: "sub_5" })))).toBe("sub_5");
    expect(subscriptionIdOf(ev("invoice.paid", inv(undefined)))).toBeNull();
    expect(subscriptionIdOf(ev("invoice.paid", { parent: null }))).toBeNull();
  });
  it("anything else is ignored", () => {
    expect(subscriptionIdOf(ev("customer.created", { id: "cus_1" }))).toBeNull();
  });
});

describe("subscriptionState", () => {
  const sub = (over: object) => ({
    id: "sub_9", status: "active", customer: "cus_9", metadata: { user_id: "u1" },
    items: { data: [{ current_period_end: 1_900_000_000 }, { current_period_end: 1_900_000_500 }] },
    ...over,
  }) as unknown as Stripe.Subscription;

  it("owner, customer, status and the latest period end", () => {
    expect(subscriptionState(sub({}))).toEqual({
      userId: "u1", customer: "cus_9", subscription: "sub_9", status: "active",
      periodEnd: new Date(1_900_000_500 * 1000).toISOString(),
    });
  });
  it("an expanded customer, no owner in metadata, no items", () => {
    const s = subscriptionState(sub({ customer: { id: "cus_x" }, metadata: {}, items: { data: [] } }));
    expect([s.customer, s.userId, s.periodEnd]).toEqual(["cus_x", null, null]);
  });
});
