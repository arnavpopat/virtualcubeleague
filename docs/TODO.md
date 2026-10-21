# TODO

Deferred work that isn't tied to a single phase. Remove items when done.

## Auth
- [ ] **Google sign-in.** Create an OAuth client in Google Cloud Console
  (authorized redirect URI: `https://cdjdsyqairsvtnbborxx.supabase.co/auth/v1/callback`),
  paste the client ID/secret into Supabase → Authentication → Providers →
  Google, then add a "Continue with Google" button on `/login` calling
  `signInWithOAuth({ provider: "google", options: { redirectTo: <origin>/auth/callback?next=… } })`.
  `/auth/callback` already handles the `code` it returns.
- [ ] **Custom SMTP** (Resend / Postmark / SendGrid) before launch. Supabase's
  built-in sender allows only a few emails per hour.

## Launch (Phase 8)
- [ ] **Scramble pool refill cron.** Store the service role key in Vault as
  `service_role_key`, set `<SITE>` in the commented `vcl-scramble-refill` job
  at the end of `supabase/schema.sql`, and apply it as a new migration. It
  POSTs `/api/admin/scrambles/refill` every 5 min while < 500 are unused.
  Until then, top up manually: `pnpm scrambles:refill`.

## Later
- [ ] Replays on resolved ranked matches (Phase 5: `Replay.tsx`).

## Housekeeping
- [ ] Delete `cstimer example.png` from the project root once it's no longer
  needed as a visual reference (it is not committed).
