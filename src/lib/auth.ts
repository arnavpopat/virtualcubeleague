// Shared sign-in helpers for route handlers and server components.
import "server-only";
import { NextResponse } from "next/server";
import type { createClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/** After a session is established: users without a username claim one first. */
export async function redirectAfterSignIn(supabase: ServerClient, origin: string, next: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?error=link`);
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).single();
  const dest = profile?.username ? next : `/onboarding?next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(`${origin}${dest}`);
}
