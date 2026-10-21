import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { LogEntry } from "@/engine";
import { loadMatch } from "@/lib/ranked/data";
import { createClient } from "@/lib/supabase/server";
import { MatchClient, type SolveView } from "./MatchClient";

export const metadata: Metadata = { title: "Ranked match · VirtualCubeLeague" };

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/ranked/m/${id}`);

  // my_matches only returns matches this user is in.
  const match = await loadMatch(supabase, user.id, id);
  if (!match) notFound();

  // RLS: own solve always; the opponent's only once the match is resolved.
  const { data: solves } = await supabase
    .from("solves").select("user_id, dnf, time_ms, qtm, tps, scramble, moves").eq("match_id", id);
  const view = (uid: string | undefined): SolveView | null => {
    const s = solves?.find((x) => x.user_id === uid);
    return s
      ? { dnf: s.dnf, time_ms: s.time_ms, qtm: s.qtm, tps: s.tps, scramble: s.scramble, moves: (s.moves ?? []) as unknown as LogEntry[] }
      : null;
  };

  const { data: me } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  return (
    <MatchClient
      myUsername={me?.username ?? null}
      userId={user.id}
      match={match}
      mine={view(user.id)}
      theirs={view(match.opponent?.id)}
    />
  );
}
