// Password rules for the register / reset forms. Supabase enforces its own minimum
// server-side too (Authentication → Policies → minimum length; set it to match).
export const MIN_PASSWORD = 8;

/** A problem with the new password pair, or null if it's fine. */
export function passwordProblem(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (password !== confirm) return "Passwords don't match.";
  return null;
}
