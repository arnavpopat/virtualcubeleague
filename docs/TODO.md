# TODO

Deferred work that isn't tied to a single phase. Remove items when done.

## Auth
- [ ] **Custom SMTP** from the domain (e.g. Resend, `noreply@virtualcubeleague.com`)
  soon: registration needs confirmation emails and Supabase's built-in sender
  allows only a few per hour.
- [ ] **Google consent screen:** publish the app (Audience → Publish) so any Google
  account can sign in, not just listed test users.

## Live rooms
- [ ] **Guest → account upgrade** keeping the guest's user id (and their room
  history): `supabase.auth.updateUser({ email })` on the anonymous session plus
  handling the email-change confirmation link. Today guests just sign up fresh.

## Launch (Phase 8)
- [ ] **Scramble pool refill cron.** Store the service role key in Vault as
  `service_role_key`, set `<SITE>` in the commented `vcl-scramble-refill` job
  at the end of `supabase/schema.sql`, and apply it as a new migration. It
  POSTs `/api/admin/scrambles/refill` every 5 min while < 500 are unused.
  Until then, top up manually: `pnpm scrambles:refill`.

## Housekeeping
- [ ] Delete `cstimer example.png` from the project root once it's no longer
  needed as a visual reference (it is not committed).
