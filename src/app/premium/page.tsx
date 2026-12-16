import type { Metadata } from "next";
import Link from "next/link";
import { card } from "@/components/ui";
import { PLANS, type Plan } from "@/lib/billing/plans";
import { planPrices, premiumEnabled } from "@/lib/billing/stripe";
import { syncCustomer } from "@/lib/billing/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { PremiumActions, type PremiumState } from "./PremiumActions";

export const metadata: Metadata = {
  title: "Premium · VirtualCubeLeague",
  description: "Support VirtualCubeLeague and get CFOP breakdowns of every solve. Everything competitive stays free.",
};

const FEATURES: { title: string; body: string; soon?: boolean }[] = [
  { title: "Supporter badge", body: "Next to your name on your profile, the leaderboards and match results." },
  { title: "CFOP breakdown of every solve", body: "Cross, each F2L pair, OLL and PLL: times, moves, TPS, recognition pauses, and which cases you got." },
  { title: "Move log view", body: "Every move with its timing, your pauses highlighted, TPS over the solve, and a reconstruction to copy." },
  { title: "Smart trainer", body: "Drills weighted toward the cases you're slow at or still learning, your history on each case, and how often it comes up in your real solves." },
];

const FAQ: { q: string; a: string }[] = [
  { q: "Does Premium help me win?", a: "No. Rating, matchmaking, inspection and solve rules are the same for everyone. Everything competitive is free." },
  { q: "Can I cancel?", a: "Any time, from Manage subscription. You keep Premium until the end of the period you've paid for, and it doesn't renew." },
  { q: "What happens to my solves if I cancel?", a: "Nothing. Your times, history, stats and replays are yours and free. Only the analysis views need Premium." },
  { q: "I'm under 18.", a: "Ask a parent or guardian before subscribing. They should pay, or agree to you paying." },
  { q: "Who handles payment?", a: "Stripe. VirtualCubeLeague never sees your card number." },
];

// Premium (new_docs/SPEC_2.md § 1, § 4.1). Switched on only where Stripe is configured; until
// then the page says "coming soon" and shows no buttons.
export default async function PremiumPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  const { checkout } = await searchParams;
  const enabled = premiumEnabled();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Catch up with Stripe first (a payment that just happened, or a missed webhook).
  if (enabled && user && !user.is_anonymous) {
    await syncCustomer(createAdminClient(), user.id).catch((e) => console.error("premium sync failed", { user: user.id, error: String(e) }));
  }
  const { data: profile } = user && !user.is_anonymous
    ? await supabase.from("profiles").select("premium_until").eq("id", user.id).maybeSingle()
    : { data: null };
  const { data: teaser } = profile ? await supabase.rpc("analysis_teaser") : { data: null };
  const analyzed = Number(teaser?.[0]?.analyzed_solves ?? 0);

  const premiumUntil = profile?.premium_until && new Date(profile.premium_until) > new Date() ? profile.premium_until : null;
  const state: PremiumState = !enabled ? "disabled" : !user ? "signed-out" : user.is_anonymous ? "guest" : premiumUntil ? "premium" : "free";
  const live = enabled ? await planPrices().catch(() => null) : null;
  // The paid period's real end (premium_until adds 3 days' grace). Billing is server-only.
  const { data: billing } = premiumUntil
    ? await createAdminClient().from("billing").select("current_period_end").eq("user_id", user!.id).maybeSingle()
    : { data: null };
  const cents = Object.fromEntries((Object.keys(PLANS) as Plan[]).map((p) => [p, live?.[p]?.cents ?? PLANS[p].cents])) as Record<Plan, number>;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12" data-testid="premium" data-state={state}>
      <header className="flex flex-col gap-3">
        {!enabled && (
          <span className="self-start rounded-full border border-accent/50 px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent">
            Coming soon
          </span>
        )}
        <h1 className="text-4xl font-semibold">VirtualCubeLeague Premium</h1>
        <p className="text-lg text-muted">
          Support the site and see where your time goes in every solve. Solo, Ranked, the Dailies, live rooms, stats and the trainer stay free.
        </p>
        {analyzed > 0 && (
          <p className="text-sm" data-testid="premium-analyzed">
            {analyzed} of your solves {analyzed === 1 ? "is" : "are"} already analyzed, ready for the CFOP breakdown.
          </p>
        )}
      </header>

      <PremiumActions state={state} cents={cents} periodEnd={billing?.current_period_end ?? premiumUntil} justPaid={checkout === "success"} />

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">What you get</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.title} className={`${card} flex flex-col gap-1.5 p-5`}>
              <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                {f.title}
                {f.soon && <span className="whitespace-nowrap rounded-full border border-line px-2 text-[11px] font-normal text-muted">coming soon</span>}
              </h3>
              <p className="text-sm text-muted">{f.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold">Questions</h2>
        <dl className="flex flex-col gap-4">
          {FAQ.map((f) => (
            <div key={f.q}>
              <dt className="font-medium">{f.q}</dt>
              <dd className="text-sm text-muted">{f.a}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          See the <Link className="link" href="/terms">Terms</Link> and <Link className="link" href="/privacy">Privacy policy</Link>.
        </p>
      </section>
    </div>
  );
}
