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
    .from("profiles").select("username, rating, rd, rating_updated_at, wins, losses, draws").eq("id", user.id).single();
  if (!profile?.username) redirect("/onboarding?next=/ranked");

  const [matches, { data: history }, { data: board }] = await Promise.all([
    loadMyMatches(supabase, user.id),
    supabase.from("rating_history").select("outcome").eq("user_id", user.id).order("created_at"),
    supabase.from("leaderboard_all_time").select("user_id"),
  ]);
  const { current, best } = winStreaks((history ?? []).map((h) => h.outcome));
  const place = (board ?? []).findIndex((r) => r.user_id === user.id);
  const stats: RankStats = {
    rating: profile.rating,
    rd: Math.round(effectiveRd(profile.rd, profile.rating_updated_at)),
    provisional: isProvisional(profile.rd, profile.rating_updated_at),
    rank: place >= 0 ? place + 1 : null,
    matches: profile.wins + profile.losses + profile.draws,
    wins: profile.wins,
    streak: current,
    bestStreak: best,
  };
  return <RankedClient userId={user.id} stats={stats} matches={matches} />;
}
