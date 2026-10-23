import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { CrossTrainer } from "./CrossTrainer";

export const metadata: Metadata = { title: "Cross trainer · VirtualCubeLeague" };

export default async function CrossTrainerPage() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  return (
    <div className="mx-auto flex max-w-4xl flex-col items-center gap-5 px-4 py-8">
      <CrossTrainer userId={user?.id ?? null} />
    </div>
  );
}
