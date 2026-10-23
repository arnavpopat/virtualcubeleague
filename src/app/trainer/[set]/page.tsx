import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SETS, isCaseSet } from "@/lib/trainer/sets";
import { TrainerSet } from "./TrainerSet";

export async function generateMetadata({ params }: { params: Promise<{ set: string }> }): Promise<Metadata> {
  const { set } = await params;
  return { title: `${isCaseSet(set) ? SETS[set].title : "Trainer"} trainer · VirtualCubeLeague` };
}

export default async function TrainerSetPage({ params }: { params: Promise<{ set: string }> }) {
  const { set } = await params;
  if (!isCaseSet(set)) notFound();
  const { data: { user } } = await (await createClient()).auth.getUser();
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10">
      <TrainerSet set={set} userId={user?.id ?? null} />
    </div>
  );
}
