// Google Identity Services (the "Sign in with Google" button), browser only.
// The account chooser opens from our own origin, so Google names virtualcubeleague.com
// instead of the Supabase project domain. The ID token it returns goes to
// supabase.auth.signInWithIdToken.

export type GsiButtonOptions = {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
  locale?: string;
};

export type GsiId = {
  initialize(config: {
    client_id: string;
    callback: (response: { credential: string }) => void;
    nonce?: string;
    ux_mode?: "popup" | "redirect";
    auto_select?: boolean;
    itp_support?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: GsiButtonOptions): void;
  cancel(): void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GsiId } };
  }
}

const SRC = "https://accounts.google.com/gsi/client";
let loading: Promise<GsiId> | null = null;

/** Loads Google's script once per page. Rejects if it can't load (blocked, offline). */
export function loadGsi(): Promise<GsiId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise<GsiId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("gsi")));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("gsi"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * A fresh nonce pair: Google embeds `hashed` (SHA-256, hex) in the ID token and
 * Supabase checks it against `raw`, so a captured token can't be replayed.
 */
export async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}
