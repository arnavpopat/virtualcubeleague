import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { UsernameForm } from "./UsernameForm";

export const metadata: Metadata = { title: "Choose a username · VirtualCubeLeague" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent("/onboarding")}`);
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).single();
  if (profile?.username) redirect(next);

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 px-4 py-20">
      <h1 className="text-2xl font-semibold">Choose a username</h1>
      <UsernameForm next={next} />
    </div>
  );
}
