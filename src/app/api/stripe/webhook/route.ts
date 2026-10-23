// POST /api/stripe/webhook: Stripe's subscription events, signature-verified. Whatever the
// event, we fetch the subscription from Stripe and store its current state, so events that
// arrive late or out of order can't leave premium wrong.
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { subscriptionIdOf } from "@/lib/billing/events";
import { premiumEnabled, stripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!premiumEnabled() || !secret) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const signature = request.headers.get("stripe-signature");
  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(payload, signature ?? "", secret);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const id = subscriptionIdOf(event);
  if (!id) return NextResponse.json({ received: true, ignored: event.type });
  try {
    const sub = await stripe().subscriptions.retrieve(id);
    const premiumUntil = await syncSubscription(createAdminClient(), sub);
    return NextResponse.json({ received: true, premium_until: premiumUntil });
  } catch (e) {
    console.error("stripe webhook failed", { event: event.id, type: event.type, error: String(e) });
    return NextResponse.json({ error: "could not process" }, { status: 500 }); // Stripe retries
  }
}
