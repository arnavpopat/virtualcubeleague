"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { goAfterSignIn } from "@/lib/afterSignIn";
import { confirmEmailRedirect, resetPasswordRedirect } from "@/lib/emailLinks";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";

const input = "rounded border border-neutral-500/40 bg-transparent px-3 py-2";
const primary = "rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black";

/** Email + password sign-in, with "Forgot password?" (emailed reset link). */
export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setUnconfirmed(false);
    const { error: err } = await createClient().auth.signInWithPassword({ email: email.trim(), password });
    if (!err) return goAfterSignIn(router, next);
    setBusy(false);
    if (err.code === "email_not_confirmed") {
      setUnconfirmed(true);
      setError("Confirm your email first: check your inbox for the link.");
    } else if (err.code === "invalid_credentials") {
      setError("Wrong email or password.");
    } else {
      setError(err.status === 429 ? "Too many attempts. Wait a minute and try again." : err.message);
    }
  };

  const resend = async () => {
    await createClient().auth.resend({
      type: "signup", email: email.trim(),
      options: { emailRedirectTo: confirmEmailRedirect(next) },
    });
    setNotice("Sent a new confirmation link.");
  };

  const sendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: resetPasswordRedirect(),
    });
    setBusy(false);
    if (err?.status === 429) setError("Too many emails sent. Wait a minute and try again.");
    else if ((err?.status ?? 0) >= 500) setError("We couldn't send the email just now. Try again in a minute.");
    else setNotice("If that email has an account, we sent a link to reset the password.");
  };

  if (mode === "forgot") {
    return (
      <form onSubmit={sendReset} className="flex flex-col gap-3" data-testid="forgot-form">
        <p className="text-sm text-neutral-500">Enter your email and we&apos;ll send a reset link.</p>
        <input type="email" required autoComplete="email" placeholder="Email" aria-label="Email"
          value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        <button type="submit" disabled={busy || !hydrated} className={primary}>{busy ? "Sending…" : "Send reset link"}</button>
        {notice && <p className="text-sm text-neutral-500" data-testid="notice">{notice}</p>}
        {error && <p className="text-sm text-red-500">{error}</p>}
        <button type="button" className="self-start text-sm underline" onClick={() => { setMode("signin"); setNotice(null); }}>
          Back to sign in
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={signIn} className="flex flex-col gap-3" data-testid="signin-form">
      <input type="email" required autoComplete="email" placeholder="Email" aria-label="Email"
        value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      <input type="password" required autoComplete="current-password" placeholder="Password" aria-label="Password"
        value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      <button type="submit" disabled={busy || !hydrated} className={primary} data-testid="signin">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {error && <p className="text-sm text-red-500" data-testid="signin-error">{error}</p>}
      {unconfirmed && <button type="button" className="self-start text-sm underline" onClick={resend}>Resend confirmation email</button>}
      {notice && <p className="text-sm text-neutral-500">{notice}</p>}
      <button type="button" className="self-start text-sm text-neutral-500 underline" onClick={() => { setMode("forgot"); setError(null); }}>
        Forgot password?
      </button>
    </form>
  );
}
