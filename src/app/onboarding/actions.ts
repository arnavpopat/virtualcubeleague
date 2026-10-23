"use server";

import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { USERNAME_HINT, USERNAME_RE } from "@/lib/username";
import { AGE_PROBLEM } from "@/lib/age";

export interface ClaimState {
  error: string | null;
  /** What was typed, so the form keeps it after an error (React resets forms after actions). */
  username?: string;
}

export async function claimUsername(_prev: ClaimState, form: FormData): Promise<ClaimState> {
  const username = String(form.get("username") ?? "").trim();
  const next = safeNext(String(form.get("next") ?? ""));
  if (!USERNAME_RE.test(username)) return { error: USERNAME_HINT, username };
  // Accounts are for 13 and older (new_docs/SPEC_2.md § 4.5). Google sign-ups confirm it here.
  if (form.get("age13") !== "on") return { error: AGE_PROBLEM, username };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/onboarding")}`);

  // Runs as the user: RLS + the column grant allow only their own username/keymap/settings.
  const { error } = await supabase.from("profiles").update({ username }).eq("id", user.id);
  if (error?.code === "23505") return { error: "That username is taken.", username };
  if (error?.code === "23514") return { error: USERNAME_HINT, username };
  if (error) return { error: "Couldn't save your username. Try again.", username };
  await supabase.auth.updateUser({ data: { age_13_plus: true } });
  // Accounts without a password (Google sign-ups) get an optional "set a password" step.
  const { data: hasPassword } = await supabase.rpc("has_password");
  redirect(hasPassword ? next : `/onboarding/password?next=${encodeURIComponent(next)}`);
}
