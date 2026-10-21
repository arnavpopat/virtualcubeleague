// Shared sign-in helpers for route handlers and server components.
import "server-only";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";
import { USERNAME_RE } from "@/lib/username";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Apply a username waiting in user metadata (set when a guest upgrades to a real
 * account; applied only once the email is confirmed, so names can't be squatted).
 * Returns the username now on the profile, or null.
 */
export async function claimPendingUsername(supabase: ServerClient, user: User): Promise<string | null> {
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  if (profile?.username) return profile.username;
  const wanted = typeof user.user_metadata?.username === "string" ? user.user_metadata.username.trim() : "";
  if (user.is_anonymous || !USERNAME_RE.test(wanted)) return null;
  const { error } = await supabase.from("profiles").update({ username: wanted }).eq("id", user.id);
  return error ? null : wanted; // taken meanwhile → onboarding asks
}

/** After a session is established: users without a username claim one first. */
export async function redirectAfterSignIn(supabase: ServerClient, origin: string, next: string) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/login?error=link`);
  const username = await claimPendingUsername(supabase, user);
  const dest = username ? next : `/onboarding?next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(`${origin}${dest}`);
}
