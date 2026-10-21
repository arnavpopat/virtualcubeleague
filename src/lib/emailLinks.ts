// Where emailed links (sign-up confirmation, password reset) land. They go to
// /auth/confirm with a token hash (verifyOtp), so they work in any browser or
// device: unlike the default PKCE links, which only work in the browser that
// asked for them. The Supabase email templates append the token:
//   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email      (Confirm signup)
//   {{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=recovery   (Reset password)
// (docs/API.md § Auth routes). Google OAuth still uses /auth/callback.

export const confirmEmailRedirect = (next: string) =>
  `${location.origin}/auth/confirm?next=${encodeURIComponent(next)}`;

export const resetPasswordRedirect = () => `${location.origin}/auth/confirm?next=${encodeURIComponent("/reset-password")}`;
