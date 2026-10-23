// POST /api/billing/portal: a Stripe Customer Portal URL (cancel, change plan or card,
// invoices) for a player who has subscribed before.
import { NextResponse } from "next/server";
import { portalConfiguration, premiumEnabled, stripe } from "@/lib/billing/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!premiumEnabled()) return NextResponse.json({ error: "premium isn't available yet" }, { status: 503 });
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const { data: billing } = await createAdminClient()
    .from("billing").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (!billing?.stripe_customer_id) return NextResponse.json({ error: "no subscription" }, { status: 404 });
  const session = await stripe().billingPortal.sessions.create({
    customer: billing.stripe_customer_id,
    configuration: await portalConfiguration(),
    return_url: `${new URL(request.url).origin}/premium`,
  });
  return NextResponse.json({ url: session.url });
}
