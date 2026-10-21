import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./ResetPasswordForm";

export const metadata: Metadata = { title: "New password · VirtualCubeLeague" };

// Reached from the emailed reset link (via /auth/callback or /auth/confirm, which sign the user in).
export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/login?error=link");
  return (
    <div className="mx-auto flex max-w-sm flex-col gap-6 px-4 py-20">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <ResetPasswordForm />
    </div>
  );
}
