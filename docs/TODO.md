# TODO

Deferred work that isn't tied to a single phase. Remove items when done.

## Legal / support
- [ ] Have someone review /privacy and /terms before a wider launch (they're a
  practical draft written from what the site actually does, not legal advice).
  **Required before taking real payments** (Premium, subscriptions, refunds, minors).

## Premium: going live (after the legal review)
- [ ] Activate the live Stripe account (business details, bank account).
- [ ] `STRIPE_SECRET_KEY=sk_live_… node scripts/stripe-setup.mjs --live` (product, prices,
  portal configuration in live mode).
- [ ] Live webhook endpoint `https://virtualcubeleague.com/api/stripe/webhook` (Stripe
  dashboard → Webhooks) for `checkout.session.completed`, `customer.subscription.*`,
  `invoice.paid`, `invoice.payment_failed`; its signing secret is `STRIPE_WEBHOOK_SECRET`.
- [ ] Vercel **Production** env: `STRIPE_SECRET_KEY` (sk_live), `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (pk_live); redeploy. Previews: the sandbox keys and a
  sandbox webhook endpoint for the preview URL.
- [ ] Production backfill: `BASE_URL=https://virtualcubeleague.com node --env-file=.env.prod.local scripts/backfill-analysis.mjs`.
