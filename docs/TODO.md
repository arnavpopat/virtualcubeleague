# TODO

Deferred work that isn't tied to a single phase. Remove items when done.

## Legal / support
- [ ] Have someone review /privacy and /terms before a wider launch (they're a
  practical draft written from what the site actually does, not legal advice).

## Optional dashboard tweak
- [ ] Supabase "Change email address" template (used when a guest upgrades) →
  `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email_change` so the link
  works on any device. Same-browser works as-is.
