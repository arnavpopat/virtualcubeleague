"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";
import { createClient } from "@/lib/supabase/client";
import { btn, input } from "@/components/ui";


export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password, password2);
    if (problem) return setError(problem);
    setBusy(true);
    const { error: err } = await createClient().auth.updateUser({ password });
    if (err) {
      setBusy(false);
      setError(err.code === "same_password" ? "That's your current password. Pick a new one." : err.message);
      return;
    }
    router.replace("/ranked");
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" data-testid="reset-form">
      <input type="password" autoComplete="new-password" placeholder={`New password (${MIN_PASSWORD}+ characters)`} aria-label="New password"
        value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      <input type="password" autoComplete="new-password" placeholder="Confirm new password" aria-label="Confirm new password"
        value={password2} onChange={(e) => setPassword2(e.target.value)} className={input} />
      <button type="submit" disabled={busy} className={btn("primary", "lg")}>
        {busy ? "Saving…" : "Save password"}
      </button>
      {error && <p className="text-sm text-danger" data-testid="reset-error">{error}</p>}
    </form>
  );
}
