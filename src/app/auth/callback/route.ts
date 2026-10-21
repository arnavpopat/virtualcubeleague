// Magic-link landing (PKCE): Supabase redirects here with ?code=… after the
// user clicks the email link in the same browser that requested it.
import { type NextRequest, NextResponse } from "next/server";
import { redirectAfterSignIn } from "@/lib/auth";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  if (!code) return NextResponse.redirect(`${origin}/login?error=link`);

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${origin}/login?error=link`);
  return redirectAfterSignIn(supabase, origin, next);
}
