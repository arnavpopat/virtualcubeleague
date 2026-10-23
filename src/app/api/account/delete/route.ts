// POST /api/account/delete { confirm }: self-serve account deletion. `confirm` must be
// the account's username (or email, if it has none). delete_account() does it all in
// one transaction: finished ranked matches stay for opponents, credited to the "deleted
// player" placeholder; everything else, including the login, is deleted. An active Premium
// subscription is cancelled in Stripe first; if that fails, nothing is deleted.
import { NextResponse } from "next/server";
import { z } from "zod";
import { premiumEnabled, stripe } from "@/lib/billing/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ confirm: z.string().min(1).max(320) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  const expected = (profile?.username ?? user.email ?? "").toLowerCase();
  if (!expected || parsed.data.confirm.trim().toLowerCase() !== expected) {
    return NextResponse.json({ error: "confirmation doesn't match" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: billing } = await admin
    .from("billing").select("stripe_subscription_id, status").eq("user_id", user.id).maybeSingle();
  if (billing?.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(billing.status ?? "")) {
    if (!premiumEnabled()) return NextResponse.json({ error: "could not cancel your subscription" }, { status: 503 });
    try {
      await stripe().subscriptions.cancel(billing.stripe_subscription_id);
    } catch (e) {
      // Already gone in Stripe is fine; anything else stops the deletion.
      if ((e as { code?: string }).code !== "resource_missing") {
        console.error("subscription cancel failed", { user: user.id, error: String(e) });
        return NextResponse.json({ error: "could not cancel your subscription; try again" }, { status: 502 });
      }
    }
  }

  const { error } = await admin.rpc("delete_account", { p_user: user.id });
  if (error) {
    console.error("delete_account failed", { user: user.id, error: error.message });
    return NextResponse.json({ error: "could not delete" }, { status: 500 });
  }
  console.info("account deleted", { user: user.id });
  await supabase.auth.signOut().catch(() => undefined); // clear this browser's session cookies
  return NextResponse.json({ ok: true });
}
