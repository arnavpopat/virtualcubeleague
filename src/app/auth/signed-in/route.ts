// Landing after a sign-in that happened in the browser (Google's button →
// signInWithIdToken): the session cookie is already set, so only route the user,
// sending accounts without a username to onboarding first.
import { type NextRequest } from "next/server";
import { redirectAfterSignIn } from "@/lib/auth";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const supabase = await createClient();
  return redirectAfterSignIn(supabase, origin, next);
}
