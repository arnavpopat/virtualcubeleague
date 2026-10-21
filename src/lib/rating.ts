// Display helpers mirroring supabase/schema.sql (effective_rd) and docs/RATING.md.

export const PROVISIONAL_RD = 110;
const C = 34.6; // RD growth per idle day
const DAY_MS = 86_400_000;

/** RD grown for inactivity, as effective_rd() computes it in SQL. */
export function effectiveRd(rd: number, updatedAt: string | null, now = Date.now()): number {
  if (!updatedAt) return rd;
  const days = (now - new Date(updatedAt).getTime()) / DAY_MS;
  return Math.min(350, Math.sqrt(rd * rd + C * C * days));
}

export function isProvisional(rd: number, updatedAt: string | null, now = Date.now()): boolean {
  return effectiveRd(rd, updatedAt, now) >= PROVISIONAL_RD;
}
