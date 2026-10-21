// Scramble pool top-up (docs/ARCHITECTURE.md § 3.1). Server only.
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { randomStateScramble } from "./generate";

type Admin = ReturnType<typeof createAdminClient>;

export const POOL_TARGET = 500;
export const MAX_BATCH = 500;

export async function unusedCount(admin: Admin): Promise<number> {
  const { count, error } = await admin
    .from("scrambles").select("id", { count: "exact", head: true }).eq("used", false);
  if (error) throw error;
  return count ?? 0;
}

/** Insert up to `count` fresh random-state scrambles if fewer than `below` are unused. */
export async function refillPool(admin: Admin, count: number, below = POOL_TARGET) {
  const before = await unusedCount(admin);
  if (before >= below) return { inserted: 0, unused: before };
  const n = Math.min(count, MAX_BATCH);
  const rows: { scramble: string }[] = [];
  for (let i = 0; i < n; i++) rows.push({ scramble: await randomStateScramble() });
  const { error } = await admin.from("scrambles").insert(rows);
  if (error) throw error;
  return { inserted: n, unused: before + n };
}
