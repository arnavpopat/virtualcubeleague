"use client";

// Subscribe (Stripe Checkout) or manage (Customer Portal). After paying, Stripe tells the
// server through the webhook, usually within seconds; until then the page checks back.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { btn, card } from "@/components/ui";
import { PLANS, type Plan, dollars } from "@/lib/billing/plans";

export type PremiumState = "disabled" | "signed-out" | "guest" | "free" | "premium";

export function PremiumActions({ state, cents, periodEnd, justPaid }: {
  state: PremiumState; cents: Record<Plan, number>; periodEnd: string | null; justPaid: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<Plan | "portal" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Back from Checkout: refresh until the webhook has switched Premium on (up to a minute).
  useEffect(() => {
    if (!justPaid || state === "premium") return;
    const id = setInterval(() => router.refresh(), 2000);
    const stop = setTimeout(() => clearInterval(id), 60_000);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
    };
  }, [justPaid, state, router]);

  const go = async (path: string, which: Plan | "portal", body?: object) => {
    setBusy(which);
    setError(null);
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (res.ok && data.url) {
      window.location.assign(data.url);
      return;
    }
    setBusy(null);
    setError(data.error ? `Couldn't continue: ${data.error}.` : "Something went wrong. Try again.");
  };

  if (state === "premium") {
    return (
      <section className={`${card} flex flex-col items-start gap-3 p-6`} data-testid="premium-active">
        <p className="text-lg font-semibold">You&apos;re a Supporter. Thank you!</p>
        <p className="text-sm text-muted">
          Your current period ends {new Date(periodEnd!).toLocaleDateString(undefined, { dateStyle: "long" })}. It renews then unless
          you&apos;ve cancelled; change plan, card or cancel in Manage subscription.
        </p>
        <button className={btn("secondary", "md")} onClick={() => go("/api/billing/portal", "portal")} disabled={busy !== null} data-testid="premium-manage">
          {busy === "portal" ? "Opening…" : "Manage subscription"}
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
      </section>
    );
  }

  const yearlySaving = Math.round(100 * (1 - cents.yearly / (12 * cents.monthly)));
  return (
    <section className="flex flex-col gap-3" data-testid="premium-plans">
      {justPaid && (
        <p className={`${card} p-4 text-sm`} data-testid="premium-pending">
          Thanks! Payment received. Your Premium switches on as soon as Stripe confirms it, usually within a few seconds.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(PLANS) as Plan[]).map((plan) => (
          <div key={plan} className={`${card} flex flex-col gap-3 p-6`}>
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">{PLANS[plan].label}</h2>
              {plan === "yearly" && yearlySaving > 0 && <span className="text-xs text-accent">save {yearlySaving}%</span>}
            </div>
            <p>
              <span className="font-mono text-3xl font-semibold">{dollars(cents[plan])}</span>
              <span className="text-muted"> / {PLANS[plan].per}</span>
            </p>
            {state === "free" && (
              <button className={btn("accent", "md")} onClick={() => go("/api/billing/checkout", plan, { plan })} disabled={busy !== null} data-testid={`subscribe-${plan}`}>
                {busy === plan ? "Opening checkout…" : `Subscribe ${PLANS[plan].label.toLowerCase()}`}
              </button>
            )}
          </div>
        ))}
      </div>
      {state === "disabled" && <p className="text-sm text-muted">Premium isn&apos;t open yet. Everything on the site is free in the meantime.</p>}
      {state === "signed-out" && (
        <p className="text-sm"><Link className="link" href="/login?next=/premium">Sign in or create an account</Link> to subscribe.</p>
      )}
      {state === "guest" && (
        <p className="text-sm"><Link className="link" href="/settings">Create an account</Link> to subscribe. Guests can&apos;t subscribe.</p>
      )}
      {state === "free" && (
        <p className="text-xs text-muted">
          You must be 18 or older, or have a parent or guardian&apos;s permission, to subscribe. Payment is handled by Stripe; cancel any time.
        </p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </section>
  );
}
