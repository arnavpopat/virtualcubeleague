// POST /api/billing/checkout { plan }: a Stripe Checkout URL for a Premium subscription.
// Accounts only (not guests), and not while premium (manage it in the portal instead). The
// subscription carries the player's id, so the webhook knows whose premium to switch on.
import { NextResponse } from "next/server";
import { z } from "zod";
import { PLANS } from "@/lib/billing/plans";
import { planPrices, premiumEnabled, stripe } from "@/lib/billing/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ plan: z.enum(["monthly", "yearly"]) });

export async function POST(request: Request) {
  if (!premiumEnabled()) return NextResponse.json({ error: "premium isn't available yet" }, { status: 503 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  if (user.is_anonymous) return NextResponse.json({ error: "create an account first" }, { status: 403 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const admin = createAdminClient();
  const { data: premium } = await admin.rpc("has_premium", { p_user: user.id });
  if (premium) return NextResponse.json({ error: "already premium" }, { status: 409 });
  const price = (await planPrices())[parsed.data.plan];
  if (!price) {
    console.error("no stripe price", { lookup_key: PLANS[parsed.data.plan].lookupKey });
    return NextResponse.json({ error: "plan not available" }, { status: 503 });
  }

  // One Stripe customer per player, made on their first checkout.
  const { data: billing } = await admin.from("billing").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  let customer = billing?.stripe_customer_id ?? null;
  if (!customer) {
    customer = (await stripe().customers.create({ email: user.email, metadata: { user_id: user.id } })).id;
    const { error } = await admin.from("billing").upsert({ user_id: user.id, stripe_customer_id: customer });
    if (error) return NextResponse.json({ error: "could not start checkout" }, { status: 500 });
  }

  const origin = new URL(request.url).origin;
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: price.id, quantity: 1 }],
    client_reference_id: user.id,
    subscription_data: { metadata: { user_id: user.id } },
    allow_promotion_codes: true,
    success_url: `${origin}/premium?checkout=success`,
    cancel_url: `${origin}/premium`,
  });
  return NextResponse.json({ url: session.url });
}
