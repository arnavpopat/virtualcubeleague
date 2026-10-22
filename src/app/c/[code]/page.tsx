import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { LogEntry } from "@/engine";
import { formatTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ChallengeClient, type ChallengeSolve } from "./ChallengeClient";

const CODE_RE = /^[A-Za-z0-9]{8}$/;

async function info(code: string) {
  if (!CODE_RE.test(code)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("challenge_info", { p_code: code });
  return Array.isArray(data) && data[0] ? data[0] : null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const c = await info((await params).code);
  if (!c) return { title: "Challenge · VirtualCubeLeague" };
  const title = `Beat ${c.creator_username ?? "a player"}'s ${formatTime(c.creator_time_ms)} · VirtualCubeLeague`;
  return { title, description: "Same scramble, one attempt, on your keyboard. Can you beat it?", openGraph: { title } };
}

// "Beat my time on this scramble" (new_docs/SPEC_2.md § 11.2). Works logged out: Start creates a
// guest session. RLS decides which solves (the target, the attempts) this viewer can replay.
export default async function ChallengePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const c = await info(code);
  if (!c) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const me = user?.id;
  const [{ data: results }, { data: mine }] = await Promise.all([
    supabase.rpc("challenge_results", { p_code: code }),
    me
      ? supabase.from("participants").select("id, started_at, deadline_at, finished_at").eq("challenge_id", c.challenge_id).eq("user_id", me).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const isCreator = me === c.creator_id;
  // Visible once I've finished (or if it's mine): the target solve and the attempts.
  const { data: solves } = isCreator || mine?.finished_at
    ? await supabase.from("solves").select("id, user_id, dnf, time_ms, scramble, moves")
        .or(`id.eq.${c.source_solve_id},challenge_id.eq.${c.challenge_id}`).limit(60)
    : { data: [] };
  const view = (s: NonNullable<typeof solves>[number]): ChallengeSolve =>
    ({ id: s.id, user_id: s.user_id, dnf: s.dnf, time_ms: s.time_ms, scramble: s.scramble, moves: (s.moves ?? []) as unknown as LogEntry[] });

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 py-10">
      <ChallengeClient
        code={code.toUpperCase()}
        creator={{ id: c.creator_id, name: c.creator_username ?? "a player", timeMs: c.creator_time_ms }}
        expired={c.expired}
        attempts={Number(c.attempts)}
        session={!user ? "none" : user.is_anonymous ? "guest" : "account"}
        me={me ?? null}
        isCreator={isCreator}
        mine={mine ? { id: mine.id, deadline_at: mine.deadline_at, finished: Boolean(mine.finished_at) } : null}
        results={(results ?? []).map((r) => ({ ...r, rank: Number(r.rank) }))}
        target={(solves ?? []).filter((s) => s.id === c.source_solve_id).map(view)[0] ?? null}
        tries={(solves ?? []).filter((s) => s.id !== c.source_solve_id).map(view)}
      />
    </div>
  );
}
