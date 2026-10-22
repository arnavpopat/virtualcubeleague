import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { StatsNav } from "../StatsNav";
import { HistoryTable } from "./HistoryTable";

export const metadata: Metadata = { title: "Solve history · VirtualCubeLeague" };

export default async function HistoryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Solve history</h1>
        <StatsNav active="/stats/history" />
      </header>
      {user ? <HistoryTable userId={user.id} /> : (
        <p className="text-muted"><Link className="link" href="/login?next=/stats/history">Sign in</Link> to see your solves.</p>
      )}
    </div>
  );
}
