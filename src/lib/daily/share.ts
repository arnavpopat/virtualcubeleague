// Public "share my Daily result" data. Privacy, as for match shares: only the sharer is named;
// everyone else is just the field size. Reads with the service role; only finished, not-removed
// results are shareable. The player can be given by username or (guests) by user id.
import "server-only";
import { type Attempt, type DailyKind, wcaAo5 } from "@/lib/daily/results";
import { createAdminClient } from "@/lib/supabase/admin";
import { USERNAME_RE } from "@/lib/username";

export interface SharedDaily {
  kind: DailyKind;
  number: number;
  day: string;
  name: string;
  rank: number;
  total: number;
  times: Attempt[];
  average: number | "DNF" | null;
  qtm: number;
  tps: number | null;
}

export async function loadSharedDaily(kind: string, number: string, who: string): Promise<SharedDaily | null> {
  if ((kind !== "scramble" && kind !== "comp") || !/^\d{1,6}$/.test(number)) return null;
  const byId = /^[0-9a-f-]{36}$/.test(who);
  if (!byId && !USERNAME_RE.test(who)) return null;
  const admin = createAdminClient();
  const { data: e } = await admin.from("daily_events").select("id, day, number, ends_at").eq("kind", kind).eq("number", Number(number)).maybeSingle();
  if (!e || new Date(e.day) > new Date()) return null;
  const { data: p } = byId
    ? await admin.from("profiles").select("id").eq("id", who).maybeSingle()
    : await admin.from("profiles").select("id").ilike("username", who.replace(/_/g, "\\_")).maybeSingle();
  if (!p) return null;
  const [{ data: board }, { data: solves }] = await Promise.all([
    admin.rpc("daily_leaderboard", { p_kind: kind, p_day: e.day, p_limit: 1_000_000 }),
    admin.from("solves").select("attempt_idx, dnf, time_ms, qtm, tps").eq("daily_event_id", e.id).eq("user_id", p.id).order("attempt_idx"),
  ]);
  const row = board?.find((r) => r.user_id === p.id);
  if (!row || !row.complete || !solves?.length) return null;
  const times = solves.map((s) => (s.dnf ? null : s.time_ms));
  return {
    kind, number: e.number, day: e.day, name: row.name, rank: Number(row.rank), total: board!.length,
    times, average: kind === "comp" ? wcaAo5(times) : null, qtm: solves[0].qtm, tps: solves[0].tps,
  };
}
