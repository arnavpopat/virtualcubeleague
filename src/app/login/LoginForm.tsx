"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setError(error.status === 429 ? "Too many emails sent. Wait a minute and try again." : error.message);
      setState("idle");
    } else {
      setState("sent");
    }
  };

  if (state === "sent") {
    return (
      <p className="rounded border border-neutral-500/30 px-4 py-3 text-sm" data-testid="login-sent">
        Check <strong>{email}</strong> for a sign-in link. Open it in this browser.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <input
        type="email" required autoFocus autoComplete="email" placeholder="you@example.com"
        value={email} onChange={(e) => setEmail(e.target.value)}
        className="rounded border border-neutral-500/40 bg-transparent px-3 py-2"
      />
      <button
        type="submit" disabled={state === "sending"}
        className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black"
      >
        {state === "sending" ? "Sending…" : "Email me a link"}
      </button>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </form>
  );
}
