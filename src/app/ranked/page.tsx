import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loadMyMatches } from "@/lib/ranked/data";
import { createClient } from "@/lib/supabase/server";
import { RankedClient } from "./RankedClient";

export const metadata: Metadata = { title: "Ranked · VirtualCubeLeague" };

export default async function RankedPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/ranked");
  if (user.is_anonymous) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p>Guest accounts can join live rooms but can&apos;t play ranked.</p>
        <Link className="underline" href="/login?next=/ranked">Sign in with email</Link>
      </div>
    );
  }
  const { data: profile } = await supabase
    .from("profiles").select("username, rating, rd, rating_updated_at, wins, losses, draws").eq("id", user.id).single();
  if (!profile?.username) redirect("/onboarding?next=/ranked");

  const matches = await loadMyMatches(supabase, user.id);
  return <RankedClient userId={user.id} profile={profile} matches={matches} />;
}
