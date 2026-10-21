/** Only same-site paths: "/solo" yes, "//evil.com", "/\\evil.com" or "https://…" no. */
export function safeNext(next: string | null | undefined, fallback = "/solo"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
