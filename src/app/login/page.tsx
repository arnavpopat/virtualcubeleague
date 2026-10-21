import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authSettings } from "@/lib/authSettings";
import { safeNext } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";
import { GoogleButton } from "./GoogleButton";
import { RegisterForm } from "./RegisterForm";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in · VirtualCubeLeague" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; notice?: string }> }) {
  const { next: rawNext, error, notice } = await searchParams;
  const next = safeNext(rawNext, "/ranked");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user && !user.is_anonymous) redirect(next);
  const settings = await authSettings();

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 px-4 py-12">
      {error === "link" && (
        <p className="rounded border border-red-500/40 px-3 py-2 text-sm text-red-500">
          That link is invalid or expired. Try again.
        </p>
      )}
      {notice === "confirmed" && (
        <p className="rounded border border-green-600/40 px-3 py-2 text-sm" data-testid="login-notice">
          Your email is confirmed. Sign in to continue.
        </p>
      )}
      {notice === "reset-other-device" && (
        <p className="rounded border border-neutral-500/40 px-3 py-2 text-sm" data-testid="login-notice">
          Open the reset link in the same browser where you asked for it, or request a new one here.
        </p>
      )}
      {user?.is_anonymous && (
        <p className="rounded border border-neutral-500/40 px-3 py-2 text-sm" data-testid="guest-banner">
          You&apos;re playing as a guest. Register below to turn this into a real account and keep your match history.
        </p>
      )}
      {settings.google && (
        <div className="mx-auto w-full max-w-sm">
          <GoogleButton next={next} />
        </div>
      )}
      <div className="grid gap-10 md:grid-cols-2">
        <section className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold">Sign in</h1>
          <SignInForm next={next} />
        </section>
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Register</h2>
          <RegisterForm next={next} confirmEmail={settings.confirmEmail} upgradeGuest={Boolean(user?.is_anonymous)} />
        </section>
      </div>
    </div>
  );
}
