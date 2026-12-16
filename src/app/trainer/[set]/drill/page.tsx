import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SETS, isCaseSet } from "@/lib/trainer/sets";
import { TrainerDrill } from "./TrainerDrill";

export const metadata: Metadata = { title: "Drill · VirtualCubeLeague" };

export default async function DrillPage({ params, searchParams }: { params: Promise<{ set: string }>; searchParams: Promise<{ cases?: string }> }) {
  const { set } = await params;
  if (!isCaseSet(set)) notFound();
  const wanted = ((await searchParams).cases ?? "").split(",").filter(Boolean);
  const ids = SETS[set].cases.map((c) => c.id).filter((id) => !wanted.length || wanted.includes(id));
  if (!ids.length) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Smart mode is premium: offered only when the server says so.
  const { data: premium } = user ? await supabase.rpc("has_premium", { p_user: user.id }) : { data: false };
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-5 px-4 py-6">
      <TrainerDrill set={set} ids={ids} userId={user?.id ?? null} premium={Boolean(premium)} />
    </div>
  );
}
