// Google sign-in without Supabase's hosted page, browser only.
//
// Our own button sends the browser to Google's sign-in page with a redirect URI on this
// site (/auth/google), so Google's account chooser names virtualcubeleague.com instead
// of the Supabase project domain. Google sends back an ID token (OpenID Connect,
// response_type=id_token) in the URL fragment; /auth/google hands it to
// supabase.auth.signInWithIdToken. No client secret is involved.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const STORE_KEY = "vcl.google-signin";

/** Where Google sends the browser back. Must be listed under the OAuth client's redirect URIs. */
export const GOOGLE_REDIRECT_PATH = "/auth/google";

type Pending = { state: string; nonce: string; next: string };

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Starts sign-in: remembers a fresh state and nonce for this tab, then leaves for Google.
 * Google embeds the hashed nonce in the ID token and Supabase checks it against the raw
 * one, so a captured token can't be replayed; the state ties the reply to this tab.
 */
export async function startGoogleSignIn(clientId: string, next: string): Promise<void> {
  const pending: Pending = { state: randomHex(16), nonce: randomHex(32), next };
  sessionStorage.setItem(STORE_KEY, JSON.stringify(pending));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${location.origin}${GOOGLE_REDIRECT_PATH}`,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: await sha256Hex(pending.nonce),
    state: pending.state,
    prompt: "select_account",
  });
  location.assign(`${AUTH_URL}?${params}`);
}

/**
 * Reads Google's reply from the URL fragment and the matching request from this tab.
 * Returns the ID token, raw nonce and destination, or null if anything doesn't match.
 */
export function takeGoogleReply(hash: string): { idToken: string; nonce: string; next: string } | null {
  const raw = sessionStorage.getItem(STORE_KEY);
  sessionStorage.removeItem(STORE_KEY);
  if (!raw) return null;
  let pending: Pending;
  try {
    pending = JSON.parse(raw) as Pending;
  } catch {
    return null;
  }
  const reply = new URLSearchParams(hash.replace(/^#/, ""));
  const idToken = reply.get("id_token");
  if (!idToken || reply.get("state") !== pending.state) return null;
  return { idToken, nonce: pending.nonce, next: pending.next };
}
