// The project's public auth settings (which providers are on, whether new accounts
// must confirm their email), so the login page never shows a dead button.
import "server-only";

export interface AuthSettings {
  google: boolean;
  confirmEmail: boolean;
}

export async function authSettings(): Promise<AuthSettings> {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      next: { revalidate: 60 },
    });
    const s = (await res.json()) as { external?: { google?: boolean }; mailer_autoconfirm?: boolean };
    return { google: Boolean(s.external?.google), confirmEmail: !s.mailer_autoconfirm };
  } catch {
    return { google: false, confirmEmail: true };
  }
}
