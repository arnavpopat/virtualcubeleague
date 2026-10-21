"use client";

// Account: how you sign in, and set / change a password. Google-only accounts have
// no password until they set one here; afterwards email + password works too (same
// account, same email).
import { useState } from "react";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";

const input = "rounded border border-neutral-500/40 bg-transparent px-3 py-2";

export function AccountSection() {
  const user = useUser();
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (!user || user.is_anonymous) return null;
  const providers = new Set((user.identities ?? []).map((i) => i.provider));
  const googleOnly = providers.has("google") && !providers.has("email");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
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
    setSaved(true);
  };

  return (
    <section className="flex flex-col gap-3" data-testid="account">
      <h2 className="text-lg font-semibold">Account</h2>
      <p className="text-sm">
        <span className="text-neutral-500">Email</span> <span className="font-mono">{user.email}</span>
        {providers.has("google") && <span className="ml-2 rounded border border-neutral-500/30 px-1.5 py-0.5 text-xs">Google</span>}
      </p>

      <form onSubmit={submit} className="flex max-w-sm flex-col gap-3" data-testid="password-form">
        <h3 className="font-medium">{googleOnly ? "Set a password" : "Change password"}</h3>
        {googleOnly && (
          <p className="text-sm text-neutral-500">
            You sign in with Google. Set a password to also sign in with {user.email} and a password.
          </p>
        )}
        <input type="password" autoComplete="new-password" placeholder={`New password (${MIN_PASSWORD}+ characters)`} aria-label="New password"
          value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        <input type="password" autoComplete="new-password" placeholder="Confirm new password" aria-label="Confirm new password"
          value={password2} onChange={(e) => setPassword2(e.target.value)} className={input} />
        <button type="submit" disabled={busy} className="self-start rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black">
          {busy ? "Saving…" : googleOnly ? "Set password" : "Change password"}
        </button>
        {error && <p className="text-sm text-red-500" data-testid="password-error">{error}</p>}
        {saved && (
          <p className="text-sm text-green-600" data-testid="password-saved">
            Password saved. You can now sign in with {user.email} and this password{providers.has("google") ? ", or with Google" : ""}.
          </p>
        )}
      </form>
    </section>
  );
}
