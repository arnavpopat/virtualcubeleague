"use client";

import { useEffect } from "react";
import { takeGoogleReply } from "@/lib/googleIdentity";
import { createClient } from "@/lib/supabase/client";

/**
 * Finishes Google sign-in: the ID token arrives in the URL fragment (never sent to a
 * server), signs in through Supabase, then /auth/signed-in routes the user on (new
 * accounts pick a username first). Anything off goes back to /login with an error.
 */
let handled = false; // the reply is single-use; React may run the effect twice in development

export function GoogleLanding() {
  useEffect(() => {
    if (handled) return;
    handled = true;
    const reply = takeGoogleReply(location.hash);
    history.replaceState(null, "", location.pathname); // drop the token from the address bar
    if (!reply) {
      location.replace("/login?error=google");
      return;
    }
    void createClient()
      .auth.signInWithIdToken({ provider: "google", token: reply.idToken, nonce: reply.nonce })
      .then(({ error }) =>
        location.replace(error ? "/login?error=google" : `/auth/signed-in?next=${encodeURIComponent(reply.next)}`),
      );
  }, []);

  return (
    <p className="mx-auto max-w-sm px-4 py-24 text-center text-sm text-muted" data-testid="google-landing">
      Signing in with Google…
    </p>
  );
}
