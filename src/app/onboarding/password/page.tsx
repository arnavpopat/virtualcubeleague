import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { PasswordStep } from "./PasswordStep";

export const metadata: Metadata = { title: "Set a password · VirtualCubeLeague" };

// Optional step after picking a username, for accounts without a password (Google sign-ups).
export default async function OnboardingPasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data: hasPassword } = await supabase.rpc("has_password");
  if (hasPassword) redirect(next);
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-4 px-4 py-20">
      <h1 className="text-2xl font-semibold">Set a password <span className="text-base font-normal text-neutral-500">(optional)</span></h1>
      <p className="text-sm text-neutral-500">
        You signed in with Google. Add a password if you&apos;d also like to sign in with {user.email} and a password.
        You can always do this later in Settings.
      </p>
      <PasswordStep next={next} />
    </div>
  );
}
