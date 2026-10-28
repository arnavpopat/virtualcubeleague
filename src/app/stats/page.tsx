import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { StatsNav } from "./StatsNav";
import { StatsOverview } from "./StatsOverview";

export const metadata: Metadata = { title: "Stats · VirtualCubeLeague" };

export default async function StatsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Premium decides on the server whether the stage panel loads (RLS gates the rows too).
  const { data: teaser } = user ? await supabase.rpc("analysis_teaser") : { data: null };
  const analysis = { premium: Boolean(teaser?.[0]?.premium), analyzed: Number(teaser?.[0]?.analyzed_solves ?? 0) };
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Stats</h1>
        <StatsNav active="/stats" />
      </header>
      {user ? (
        <StatsOverview userId={user.id} analysis={analysis} />
      ) : (
        <p className="text-muted" data-testid="stats-signin">
          <Link className="link" href="/login?next=/stats">Sign in</Link> to see your averages, personal bests and history.
        </p>
      )}
    </div>
  );
}
