"use client";

// Settings → Premium: subscribers manage their subscription here (Stripe's Customer Portal);
// everyone else gets a link to the plans, where Premium is switched on (the publishable key is
// set only there).
import Link from "next/link";
import { useEffect, useState } from "react";
import { isSupporter } from "@/components/SupporterBadge";
import { btn } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";

const PREMIUM_ON = Boolean(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);

export function PremiumSection() {
  const user = useUser();
  const userId = user && !user.is_anonymous ? user.id : null;
  const [until, setUntil] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    void createClient().from("profiles").select("premium_until").eq("id", userId).maybeSingle()
      .then(({ data }) => setUntil(data?.premium_until ?? null));
  }, [userId]);

  if (!userId || until === undefined) return null;
  const premium = isSupporter(until);
  if (!premium && !PREMIUM_ON) return null;

  const manage = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/billing/portal", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { url?: string };
    if (res.ok && data.url) return window.location.assign(data.url);
    setBusy(false);
    setError("Couldn't open the subscription page. Try again.");
  };

  return (
    <section className="flex flex-col items-start gap-3" data-testid="settings-premium">
      <h2 className="text-lg">Premium</h2>
      {premium ? (
        <>
          <p className="text-sm">You&apos;re a Supporter. Change plan or card, see invoices, or cancel:</p>
          <button className={btn("secondary", "md")} onClick={manage} disabled={busy} data-testid="settings-manage">
            {busy ? "Opening…" : "Manage subscription"}
          </button>
          {error && <p className="text-sm text-danger">{error}</p>}
        </>
      ) : (
        <p className="text-sm text-muted">
          Support the site and get CFOP breakdowns of your solves. <Link className="link" href="/premium">See Premium</Link>
        </p>
      )}
    </section>
  );
}
