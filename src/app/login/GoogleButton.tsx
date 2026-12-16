"use client";

import { useState } from "react";
import { GoogleLogo } from "@/components/icons";
import { startGoogleSignIn } from "@/lib/googleIdentity";
import { createClient } from "@/lib/supabase/client";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/**
 * "Continue with Google". With NEXT_PUBLIC_GOOGLE_CLIENT_ID set it goes to Google's sign-in
 * page and back to /auth/google, so Google's chooser names virtualcubeleague.com. Without
 * it, falls back to Supabase's hosted flow (→ /auth/callback), which names the Supabase
 * project domain instead.
 */
export function GoogleButton({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      if (CLIENT_ID) {
        await startGoogleSignIn(CLIENT_ID, next);
        return; // the browser is on its way to Google
      }
      const { error: e } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (e) throw e;
    } catch {
      setError("Google sign-in isn't available right now.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button" onClick={go} disabled={busy} data-testid="google"
        className={
          "inline-flex h-11 w-full select-none items-center justify-center gap-3 rounded-xl border border-line-strong " +
          "bg-surface text-[15px] font-medium text-fg transition-[background-color,border-color,transform] duration-200 " +
          "ease-fluid hover:border-muted/50 hover:bg-surface-2 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60"
        }
      >
        <GoogleLogo size={18} />
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
