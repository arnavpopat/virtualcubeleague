// Landing for emailed links (sign-up confirmation, password reset) and e2e sign-ins.
//
// Two link styles arrive here:
// - ?token_hash=…&type=…  Custom email templates (needs custom SMTP). Verified here
//   with verifyOtp, so the link works on any device.
// - ?code=…               Supabase's default templates (PKCE). Supabase has already
//   confirmed the email before redirecting; exchanging the code for a session only
//   works in the browser that asked for the link. Elsewhere we say so plainly.
import { type NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { redirectAfterSignIn } from "@/lib/auth";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["magiclink", "email", "signup", "invite", "recovery", "email_change"];

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const supabase = await createClient();

  const code = searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirectAfterSignIn(supabase, origin, next);
    // Opened on another device/browser: the email is confirmed, but no session here.
    const reason = next === "/reset-password" ? "reset-other-device" : "confirmed";
    return NextResponse.redirect(`${origin}/login?notice=${reason}`);
  }

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (!tokenHash || !type || !TYPES.includes(type)) return NextResponse.redirect(`${origin}/login?error=link`);
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(`${origin}/login?error=link`);
  return redirectAfterSignIn(supabase, origin, next);
}
