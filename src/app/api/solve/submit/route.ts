// POST /api/solve/submit (docs/API.md): the verified submit path for ranked
// matches, live rounds, daily attempts and challenges. Client-reported times are never trusted.
import { NextResponse } from "next/server";
import { z } from "zod";
import { type MoveLog, verify } from "@/engine";
import { saveAnalysis } from "@/lib/analysis/save";
import { createAdminClient } from "@/lib/supabase/admin";
import { announceRoundProgress } from "@/lib/live/announce";
import { dailyOutlier, dailyScramble, dailySummary } from "@/lib/daily/server";
import { matchSummary } from "@/lib/ranked/summary";
import { createClient } from "@/lib/supabase/server";

const Move = z.object({ m: z.string().max(4), t: z.number().finite() });
const Body = z.union([
  z.object({
    participant_id: z.string().uuid(),
    moves: z.array(Move).min(1).max(1000),
    inspection_ms: z.number().int().min(0).max(600_000),
  }),
  // Inspection ran out (or the player gave up): record the DNF now instead of at the deadline.
  z.object({ participant_id: z.string().uuid(), dnf: z.literal(true) }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });
  const body = parsed.data;

  const admin = createAdminClient();
  const { data: p } = await admin
    .from("participants")
    .select("id, user_id, match_id, room_round_id, daily_event_id, attempt_idx, challenge_id, started_at, finished_at")
    .eq("id", body.participant_id)
    .maybeSingle();
  if (!p || p.user_id !== user.id) return NextResponse.json({ error: "not your solve" }, { status: 404 });
  if (p.finished_at) return NextResponse.json({ error: "already submitted" }, { status: 409 });

  const scramble = await scrambleFor(admin, p);
  if (scramble === null) return NextResponse.json({ error: "no scramble" }, { status: 500 });

  let dnf = false;
  let timeMs: number | null = null;
  let qtm = 0;
  let htm = 0;
  let inspectionMs: number | null = null;
  let moves: unknown = [];
  let flags: string[] = [];

  if ("dnf" in body) {
    dnf = true;
  } else {
    const v = verify(scramble, body.moves);
    if (!v.ok) {
      console.warn("verify failed", { participant: p.id, reason: v.reason });
      return NextResponse.json({ error: v.reason }, { status: 422 });
    }
    // The solve can't take longer than the time since the scramble was revealed.
    const elapsed = Date.now() - new Date(p.started_at).getTime();
    flags = [...v.flags];
    if (elapsed < v.time_ms) {
      dnf = true;
      flags.push("CLOCK_MISMATCH");
    }
    timeMs = v.time_ms;
    if (p.daily_event_id && !dnf && (await dailyOutlier(admin, user.id, p.daily_event_id, p.attempt_idx!, timeMs))) {
      flags.push("DAILY_OUTLIER");
    }
    qtm = v.qtm;
    htm = v.htm;
    inspectionMs = body.inspection_ms;
    moves = body.moves;
  }

  // solve_submit also DNFs late submissions and excess inspection (server-measured).
  const { error } = await admin.rpc("solve_submit", {
    p_participant: p.id,
    p_dnf: dnf,
    p_time_ms: timeMs as number,
    p_qtm: qtm,
    p_htm: htm,
    p_inspection_ms: inspectionMs as number,
    p_moves: moves as never,
    p_flags: flags,
  });
  if (error) {
    if (error.message.includes("already submitted")) return NextResponse.json({ error: "already submitted" }, { status: 409 });
    console.error("solve_submit failed", { participant: p.id, error: error.message });
    return NextResponse.json({ error: "could not save" }, { status: 500 });
  }
  console.info("solve submitted", { participant: p.id, match: p.match_id, daily: p.daily_event_id, dnf, flags });

  const { data: saved } = await admin
    .from("solves").select("id, dnf, time_ms, qtm, tps").eq("participant_id", p.id).single();
  // Every finished solve is analyzed, free or premium (premium unlocks reading it).
  if (saved && !saved.dnf && !("dnf" in body)) await saveAnalysis(admin, saved.id, user.id, scramble, body.moves as MoveLog);
  const solve = saved && { dnf: saved.dnf, time_ms: saved.time_ms, qtm: saved.qtm, tps: saved.tps };
  const match = p.match_id ? await matchSummary(admin, p.match_id, user.id) : undefined;
  // Live round: tell the room (player_finished, then round/match results once resolved).
  if (p.room_round_id) await announceRoundProgress(admin, p.room_round_id, user.id);
  const daily = p.daily_event_id ? await dailySummary(admin, p.daily_event_id, user.id) : undefined;
  return NextResponse.json({ solve, match, daily });
}

type Admin = ReturnType<typeof createAdminClient>;

async function scrambleFor(
  admin: Admin,
  p: { match_id: string | null; room_round_id: string | null; daily_event_id: string | null; attempt_idx: number | null; challenge_id: string | null },
) {
  if (p.daily_event_id) return dailyScramble(admin, p.daily_event_id, p.attempt_idx!);
  if (p.challenge_id) {
    const { data } = await admin.from("challenges").select("scramble").eq("id", p.challenge_id).single();
    return data?.scramble ?? null;
  }
  if (p.match_id) {
    const { data } = await admin.from("matches").select("scramble").eq("id", p.match_id).single();
    return data?.scramble ?? null;
  }
  const { data } = await admin.from("room_rounds").select("scramble").eq("id", p.room_round_id!).single();
  return data?.scramble ?? null;
}
