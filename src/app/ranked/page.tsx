import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { effectiveRd, isProvisional } from "@/lib/rating";
import { loadMyMatches } from "@/lib/ranked/data";
import { createClient } from "@/lib/supabase/server";
import { winStreaks } from "@/lib/tiers";
import type { RankStats } from "./RankCard";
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
        <Link className="link" href="/login?next=/ranked">Sign in with email</Link>
      </div>
    );
  }
  const { data: profile } = await supabase
    .from("profiles").select("username, rating, rd, rating_updated_at, wins, losses, draws, created_at").eq("id", user.id).single();
  if (!profile?.username) redirect("/onboarding?next=/ranked");

  const [matches, { data: history }, { data: rank }] = await Promise.all([
    loadMyMatches(supabase, user.id),
    // Newest 1000 (the API's row cap), so the recent end is never cut off.
    supabase.from("rating_history").select("outcome, rating_before, rating_after, created_at")
      .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1000),
    supabase.rpc("player_rank", { p_user: user.id }),
  ]);
  const rows = (history ?? []).reverse(); // oldest first
  const { current, best } = winStreaks(rows.map((h) => h.outcome));
  const stats: RankStats = {
    rating: profile.rating,
    rd: Math.round(effectiveRd(profile.rd, profile.rating_updated_at)),
    provisional: isProvisional(profile.rd, profile.rating_updated_at),
    rank: rank ?? null,
    matches: profile.wins + profile.losses + profile.draws,
    wins: profile.wins,
    streak: current,
    bestStreak: best,
  };
  return <RankedClient userId={user.id} stats={stats} history={rows} joinedAt={profile.created_at} matches={matches} />;
}
