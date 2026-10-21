// Where emailed links (sign-up confirmation, password reset) land: /auth/confirm.
// With Supabase's default templates the link carries a PKCE ?code= (same browser
// only; elsewhere /auth/confirm says the email is confirmed). With custom SMTP the
// templates can append a token hash instead, which works on any device:
//   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email      (Confirm signup)
//   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery   (Reset password)
// (docs/API.md § Auth routes). Google OAuth still uses /auth/callback.

/** Sign-up confirmation lands on your own profile (/me → /u/<username>). */
export const confirmEmailRedirect = () => `${location.origin}/auth/confirm?next=${encodeURIComponent("/me")}`;

export const resetPasswordRedirect = () => `${location.origin}/auth/confirm?next=${encodeURIComponent("/reset-password")}`;
