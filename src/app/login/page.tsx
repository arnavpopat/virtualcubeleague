import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in · VirtualCubeLeague" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect(safeNext(next));

  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 px-4 py-20">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="text-sm text-neutral-500">We&apos;ll email you a link. No password needed.</p>
      {error === "link" && (
        <p className="rounded border border-red-500/40 px-3 py-2 text-sm text-red-500">
          That sign-in link is invalid or expired. Request a new one.
        </p>
      )}
      <LoginForm next={safeNext(next)} />
    </div>
  );
}
