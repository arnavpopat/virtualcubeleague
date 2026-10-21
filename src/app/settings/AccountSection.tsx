"use client";

// Account: how you sign in, and set / change a password. Accounts without one
// (Google sign-ups) get "Set a password"; afterwards email + password works too.
// Whether a password exists comes from has_password(): the browser can't see it.
import { useEffect, useState } from "react";
import { SetPasswordForm } from "@/components/SetPasswordForm";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";
import { DeleteAccount } from "./DeleteAccount";

export function AccountSection() {
  const user = useUser();
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const userId = user && !user.is_anonymous ? user.id : null;

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    void supabase.rpc("has_password").then(({ data }) => setHasPassword(Boolean(data)));
    void supabase.from("profiles").select("username").eq("id", userId).maybeSingle().then(({ data }) => setUsername(data?.username ?? null));
  }, [userId]);

  if (!user || user.is_anonymous || hasPassword === null) return null;
  const google = (user.identities ?? []).some((i) => i.provider === "google");

  return (
    <section className="flex flex-col gap-3" data-testid="account" data-has-password={hasPassword}>
      <h2 className="text-lg font-semibold">Account</h2>
      <p className="text-sm">
        <span className="text-neutral-500">Email</span> <span className="font-mono">{user.email}</span>
        {google && <span className="ml-2 rounded border border-neutral-500/30 px-1.5 py-0.5 text-xs">Google</span>}
      </p>
      <h3 className="font-medium" data-testid="password-heading">{hasPassword ? "Change password" : "Set a password"}</h3>
      {!hasPassword && (
        <p className="text-sm text-neutral-500">
          {google ? "You sign in with Google. " : ""}Set a password to also sign in with {user.email} and a password.
        </p>
      )}
      <SetPasswordForm
        submitLabel={hasPassword ? "Change password" : "Set password"}
        onSaved={() => {
          setHasPassword(true);
          setSaved(true);
        }}
      />
      {saved && (
        <p className="text-sm text-green-600" data-testid="password-saved">
          Password saved. You can sign in with {user.email} and this password{google ? ", or with Google" : ""}.
        </p>
      )}
      <h3 className="mt-4 font-medium">Delete account</h3>
      <DeleteAccount confirmWith={username ?? user.email ?? ""} />
    </section>
  );
}
