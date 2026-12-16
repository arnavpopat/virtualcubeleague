"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { loadGsi, makeNonce } from "@/lib/googleIdentity";
import { GoogleRedirectButton } from "./GoogleRedirectButton";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/**
 * Google's own "Continue with Google" button. Its account chooser opens from this site,
 * so it reads "to continue to virtualcubeleague.com". The ID token signs in through
 * Supabase, then /auth/signed-in sends new accounts to pick a username. Without a client
 * ID, or if Google's script can't load, falls back to the Supabase redirect flow.
 */
export function GoogleButton({ next }: { next: string }) {
  const slot = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(!CLIENT_ID);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clientId = CLIENT_ID;
    if (!clientId) return;
    let live = true;
    let observer: MutationObserver | null = null;

    const setup = async () => {
      const [gsi, nonce] = await Promise.all([loadGsi(), makeNonce()]);
      if (!live || !slot.current) return;
      gsi.initialize({
        client_id: clientId,
        nonce: nonce.hashed,
        ux_mode: "popup",
        itp_support: true,
        callback: async ({ credential }) => {
          setBusy(true);
          setError(null);
          const { error: e } = await createClient().auth.signInWithIdToken({
            provider: "google",
            token: credential,
            nonce: nonce.raw,
          });
          if (e) {
            setBusy(false);
            setError("Google sign-in didn't work. Try again.");
            if (live) void setup(); // a fresh nonce for the next try
            return;
          }
          location.assign(`/auth/signed-in?next=${encodeURIComponent(next)}`);
        },
      });

      // Google draws the button; redraw it in the matching style when the theme changes.
      const draw = () => {
        const el = slot.current;
        if (!el) return;
        el.replaceChildren();
        gsi.renderButton(el, {
          type: "standard",
          theme: document.documentElement.dataset.theme === "light" ? "outline" : "filled_black",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          width: Math.min(400, Math.round(el.getBoundingClientRect().width)),
          locale: "en",
        });
      };
      draw();
      observer?.disconnect();
      observer = new MutationObserver(draw);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    };

    setup().catch(() => live && setFallback(true));
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [next]);

  if (fallback) return <GoogleRedirectButton next={next} />;
  return (
    <div className="flex flex-col gap-2" data-testid="google">
      <div ref={slot} className={`flex min-h-11 w-full justify-center ${busy ? "pointer-events-none opacity-50" : ""}`} />
      {busy && <p className="text-center text-sm text-muted">Signing in…</p>}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
