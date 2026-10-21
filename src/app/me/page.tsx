import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// /me → your own profile. Where sign-up confirmation emails land.
export default async function MePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/login?next=/me");
  const { data: p } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  redirect(p?.username ? `/u/${p.username}` : "/onboarding?next=/me");
}
