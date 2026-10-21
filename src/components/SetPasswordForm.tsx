"use client";

// New password + confirm → supabase.auth.updateUser. Used by Settings (set / change)
// and the optional onboarding step for Google sign-ups.
import { useState } from "react";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";
import { createClient } from "@/lib/supabase/client";

const input = "rounded border border-neutral-500/40 bg-transparent px-3 py-2";

export function SetPasswordForm({ submitLabel, onSaved }: { submitLabel: string; onSaved: () => void }) {
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, password2);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(
        err.code === "same_password" ? "That's already your password."
          : err.code === "reauthentication_needed" ? "For security, sign out and back in, then set your password."
          : err.code === "weak_password" ? `Choose a stronger password (at least ${MIN_PASSWORD} characters).`
          : err.message,
      );
      return;
    }
    setPassword("");
    setPassword2("");
    onSaved();
  };

  return (
    <form onSubmit={submit} className="flex max-w-sm flex-col gap-3" data-testid="password-form">
      <input type="password" autoComplete="new-password" placeholder={`New password (${MIN_PASSWORD}+ characters)`} aria-label="New password"
        value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      <input type="password" autoComplete="new-password" placeholder="Confirm new password" aria-label="Confirm new password"
        value={password2} onChange={(e) => setPassword2(e.target.value)} className={input} />
      <button type="submit" disabled={busy} data-testid="password-submit"
        className="self-start rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black">
        {busy ? "Saving…" : submitLabel}
      </button>
      {error && <p className="text-sm text-red-500" data-testid="password-error">{error}</p>}
    </form>
  );
}
