// Signed solo scrambles: the server hands out a scramble plus a token, and
// /api/solo/submit only accepts scrambles it issued (to this user). Stops a
// client from inventing an easy scramble for its solo history.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SOLO_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const keyFrom = (secret: string) => createHmac("sha256", secret).update("vcl-solo-scramble-v1").digest();

function mac(secret: string, userId: string, issuedAt: number, scramble: string): Buffer {
  return createHmac("sha256", keyFrom(secret)).update(`${userId}|${issuedAt}|${scramble}`).digest();
}

export function signScramble(secret: string, userId: string, scramble: string, issuedAt = Date.now()): string {
  return `${issuedAt}.${mac(secret, userId, issuedAt, scramble).toString("base64url")}`;
}

/** The issue time (ms) if the token is valid for this user and scramble, else null. */
export function verifyScrambleToken(
  secret: string, userId: string, scramble: string, token: string, now = Date.now(),
): number | null {
  const [issued, sig] = token.split(".");
  const issuedAt = Number(issued);
  if (!sig || !Number.isSafeInteger(issuedAt) || issuedAt > now || now - issuedAt > SOLO_TOKEN_MAX_AGE_MS) return null;
  const given = Buffer.from(sig, "base64url");
  const expected = mac(secret, userId, issuedAt, scramble);
  return given.length === expected.length && timingSafeEqual(given, expected) ? issuedAt : null;
}
