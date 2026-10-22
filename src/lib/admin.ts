// Admin gate for /admin pages: the signed-in user's own profiles.is_admin.
import "server-only";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** 404s for everyone who isn't an admin (no hint that the page exists). */
export async function requireAdmin(): Promise<string> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) notFound();
  const { data: p } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!p?.is_admin) notFound();
  return user.id;
}
