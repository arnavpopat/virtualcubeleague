"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { USERNAME_HINT, USERNAME_RE } from "@/lib/username";

export interface ClaimState {
  error: string | null;
}

export async function claimUsername(_prev: ClaimState, form: FormData): Promise<ClaimState> {
  const username = String(form.get("username") ?? "").trim();
  const next = safeNext(String(form.get("next") ?? ""));
  if (!USERNAME_RE.test(username)) return { error: USERNAME_HINT };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/onboarding")}`);

  // Runs as the user: RLS + the column grant allow only their own username/keymap/settings.
  const { error } = await supabase.from("profiles").update({ username }).eq("id", user.id);
  if (error?.code === "23505") return { error: "That username is taken." };
  if (error?.code === "23514") return { error: USERNAME_HINT };
  if (error) return { error: "Couldn't save your username. Try again." };
  // Accounts without a password (Google sign-ups) get an optional "set a password" step.
  const { data: hasPassword } = await supabase.rpc("has_password");
  redirect(hasPassword ? next : `/onboarding/password?next=${encodeURIComponent(next)}`);
}
