"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { goAfterSignIn } from "@/lib/afterSignIn";
import { AGE_PROBLEM } from "@/lib/age";
import { confirmEmailRedirect } from "@/lib/emailLinks";
import { MIN_PASSWORD, passwordProblem } from "@/lib/password";
import { createClient } from "@/lib/supabase/client";
import { USERNAME_HINT, USERNAME_RE } from "@/lib/username";
import { useHydrated } from "@/lib/useHydrated";
import { btn, input, notice } from "@/components/ui";

/**
 * Username, email ×2, password ×2. The username rides along in the sign-up's user
 * metadata; the database's new-user trigger saves it (or leaves it empty if it was
 * taken in the meantime, and /onboarding asks).
 *
 * Accounts are for 13 and older (new_docs/SPEC_2.md § 4.5): the box must be ticked, and the
 * confirmation is kept in the user metadata (age_13_plus). Younger players can still play as
 * guests.
 *
 * For a guest (anonymous session) it *upgrades* the current account instead, so the
 * guest's id and match history carry over: email + password are set now, the email is
 * confirmed by link, and the username is applied once it is (claimPendingUsername).
 */
export function RegisterForm({ next, confirmEmail, upgradeGuest = false }: { next: string; confirmEmail: boolean; upgradeGuest?: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [email2, setEmail2] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [available, setAvailable] = useState<boolean | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [over13, setOver13] = useState(false);

  // Live availability check (debounced).
  useEffect(() => {
    setAvailable(null);
    if (!USERNAME_RE.test(username)) return;
    const id = setTimeout(async () => {
      const { data } = await createClient().rpc("username_available", { p_username: username });
      setAvailable(Boolean(data));
    }, 350);
    return () => clearTimeout(id);
  }, [username]);

  const usernameProblem = !USERNAME_RE.test(username) ? USERNAME_HINT : available === false ? "That username is taken." : null;
  const emailProblem = email2 && email.trim().toLowerCase() !== email2.trim().toLowerCase() ? "Emails don't match." : null;
  const pwProblem = password || password2 ? passwordProblem(password, password2) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    const problem = usernameProblem ?? (email.trim().toLowerCase() !== email2.trim().toLowerCase() ? "Emails don't match." : null)
      ?? passwordProblem(password, password2);
    if (problem) {
      setError(problem);
      return;
    }
    if (!over13) {
      setError(AGE_PROBLEM);
      return;
    }
    setBusy(true);
    // Sign-up waits for the confirmation email to be handed to the mail server; say so if that's slow.
    const slowTimer = setTimeout(() => setSlow(true), 8000);
    if (upgradeGuest) {
      const { error: upErr } = await createClient().auth.updateUser(
        { email: email.trim(), password, data: { username, age_13_plus: true } },
        { emailRedirectTo: confirmEmailRedirect() },
      );
      clearTimeout(slowTimer);
      setSlow(false);
      setBusy(false);
      if (upErr) {
        setError(
          upErr.code === "email_exists" ? "An account with that email already exists. Sign in instead."
            : (upErr.status ?? 0) >= 500 ? "We couldn't send the confirmation email just now. Try again in a minute."
            : upErr.code === "weak_password" ? `Choose a stronger password (at least ${MIN_PASSWORD} characters).`
            : upErr.message,
        );
        return;
      }
      setSentTo(email.trim());
      return;
    }
    const { data, error: err } = await createClient().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { username, age_13_plus: true },
        emailRedirectTo: confirmEmailRedirect(),
      },
    });
    clearTimeout(slowTimer);
    setSlow(false);
    if (err) {
      setBusy(false);
      setError(
        (err.status ?? 0) >= 500 ? "We couldn't send the confirmation email just now. Try again in a minute."
          : err.status === 429 ? "Too many sign-ups right now. Try again in a few minutes."
          : err.code === "user_already_exists" ? "An account with that email already exists. Sign in instead."
          : err.code === "weak_password" ? `Choose a stronger password (at least ${MIN_PASSWORD} characters).`
          : err.message,
      );
      return;
    }
    if (data.session) return goAfterSignIn(router, next); // email confirmation turned off
    setSentTo(email.trim());
    setBusy(false);
  };

  if (sentTo) {
    return (
      <div className={`${notice("success")} flex flex-col gap-3`} data-testid="register-sent">
        <p>
          Almost done. We sent a confirmation link to <strong>{sentTo}</strong>. Open it on any device and you&apos;re in.
          {upgradeGuest && " Until then you're still playing as a guest."}
        </p>
        <button
          className={btn("secondary", "sm", "self-start")}
          onClick={() => createClient().auth.resend({
            type: upgradeGuest ? "email_change" : "signup", email: sentTo,
            options: { emailRedirectTo: confirmEmailRedirect() },
          })}
        >
          Resend the link
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" data-testid="register-form" noValidate>
      <div className="flex flex-col gap-1">
        <input
          autoComplete="username" placeholder="Username" aria-label="Username" maxLength={20}
          value={username} onChange={(e) => setUsername(e.target.value)} className={`${input} font-mono`}
        />
        <p className={`text-xs ${username && usernameProblem ? "text-danger" : "text-muted"}`} data-testid="username-status">
          {username === "" ? `${USERNAME_HINT}. Public, shows on leaderboards.`
            : usernameProblem ?? (available ? "Available" : "Checking…")}
        </p>
      </div>
      <input type="email" autoComplete="email" placeholder="Email" aria-label="Email"
        value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      <input type="email" autoComplete="email" placeholder="Confirm email" aria-label="Confirm email"
        value={email2} onChange={(e) => setEmail2(e.target.value)} className={input} />
      {emailProblem && <p className="text-xs text-danger">{emailProblem}</p>}
      <input type="password" autoComplete="new-password" placeholder={`Password (${MIN_PASSWORD}+ characters)`} aria-label="Password"
        value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
      <input type="password" autoComplete="new-password" placeholder="Confirm password" aria-label="Confirm password"
        value={password2} onChange={(e) => setPassword2(e.target.value)} className={input} />
      {pwProblem && (touched || password2) && <p className="text-xs text-danger">{pwProblem}</p>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={over13} onChange={(e) => setOver13(e.target.checked)} data-testid="age-confirm" className="h-4 w-4 accent-[var(--accent)]" />
        I am 13 or older
      </label>
      <button
        type="submit" disabled={busy || !hydrated} data-testid="register"
        className={btn("accent", "lg")}
      >
        {busy ? "Creating account…" : "Create account"}
      </button>
      {slow && <p className="text-sm text-muted" data-testid="register-slow">Still working: sending your confirmation email…</p>}
      {error && <p className="text-sm text-danger" data-testid="register-error">{error}</p>}
      <p className="text-xs text-muted">
        {confirmEmail && "We'll email you a link to confirm the address. "}
        By creating an account you agree to the <a className="link" href="/terms">Terms</a> and{" "}
        <a className="link" href="/privacy">Privacy Policy</a>.
      </p>
    </form>
  );
}
