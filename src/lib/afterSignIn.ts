"use client";

import type { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** After a password sign-in: users without a username pick one first. */
export async function goAfterSignIn(router: ReturnType<typeof useRouter>, next: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: p } = user
    ? await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle()
    : { data: null };
  router.replace(p?.username ? next : `/onboarding?next=${encodeURIComponent(next)}`);
  router.refresh();
}
