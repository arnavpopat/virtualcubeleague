import { SupporterBadge, isSupporter } from "@/components/SupporterBadge";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RatingChart, type RatingPoint } from "@/components/RatingChart";
import { formatTime } from "@/lib/format";
import { effectiveRd, isProvisional } from "@/lib/rating";
import { createClient } from "@/lib/supabase/server";
import { USERNAME_RE } from "@/lib/username";

type Params = Promise<{ username: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username } = await params;
  return { title: `${username} · VirtualCubeLeague` };
}

export default async function ProfilePage({ params }: { params: Params }) {
  const { username } = await params;
  if (!USERNAME_RE.test(username)) notFound();

  const supabase = await createClient();
  // Usernames are unique case-insensitively; "_" is a LIKE wildcard, so escape it.
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, rating, rd, rating_updated_at, wins, losses, draws, best_single_ms, created_at, premium_until")
    .ilike("username", username.replace(/_/g, "\\_"))
    .maybeSingle();
  if (!profile?.username) notFound();
  if (profile.username !== username) redirect(`/u/${profile.username}`);

  const { data: { user } } = await supabase.auth.getUser();
  const isMe = user?.id === profile.id;

  const [{ data: history }, { data: solos }, { data: series }, { data: compStreak }, { data: scrambleStreak }] = await Promise.all([
    supabase
      .from("rating_history")
      .select("id, outcome, rating_before, rating_after, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(20),
    // Solo history is private: RLS only returns the viewer's own solves.
    isMe
      ? supabase
          .from("solves")
          .select("id, time_ms, qtm, tps, scramble, created_at")
          .eq("user_id", profile.id)
          .eq("mode", "solo")
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: null }),
    supabase
      .from("rating_history")
      .select("outcome, rating_before, rating_after, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: true })
      .limit(500),
    supabase.rpc("daily_streak", { p_user: profile.id, p_kind: "comp" }),
    supabase.rpc("daily_streak", { p_user: profile.id, p_kind: "scramble" }),
  ]);

  const points: RatingPoint[] = series?.length
    ? [
        { rating: series[0].rating_before, at: profile.created_at, outcome: null },
        ...series.map((h) => ({ rating: h.rating_after, at: h.created_at, outcome: h.outcome })),
      ]
    : [];

  const provisional = isProvisional(profile.rd, profile.rating_updated_at);
  const rd = Math.round(effectiveRd(profile.rd, profile.rating_updated_at));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="flex items-center gap-3 font-mono text-3xl">
          <span data-testid="profile-name">{profile.username}</span>
          {isSupporter(profile.premium_until) && <SupporterBadge />}
        </h1>
        <p className="text-sm text-muted">Joined {new Date(profile.created_at).toLocaleDateString()}</p>
      </header>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Stat label="Rating" value={`${Math.round(profile.rating)} ±${rd}`} note={provisional ? "Provisional" : undefined} />
        <Stat label="Record" value={`${profile.wins}–${profile.losses}–${profile.draws}`} note="W–L–D" />
        <Stat label="Best single" value={profile.best_single_ms != null ? formatTime(profile.best_single_ms) : "–"} note="ranked, live & daily" />
        <Stat label="Matches" value={String(profile.wins + profile.losses + profile.draws)} />
        <Stat label="Daily Comp streak" value={String(compStreak ?? 0)} note={compStreak === 1 ? "day" : "days"} />
        <Stat label="Daily Scramble streak" value={String(scrambleStreak ?? 0)} note={scrambleStreak === 1 ? "day" : "days"} />
      </section>

      <section>
        <RatingChart points={points} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg">Recent ranked matches</h2>
        {history && history.length > 0 ? (
          <ul className="font-mono text-sm">
            {history.map((h) => {
              const delta = Math.round(h.rating_after) - Math.round(h.rating_before);
              return (
                <li key={h.id} className="flex justify-between border-b border-line py-1">
                  <span>{h.outcome ?? "–"}</span>
                  <span className={delta >= 0 ? "text-success" : "text-danger"}>{delta >= 0 ? `+${delta}` : `−${-delta}`}</span>
                  <span className="text-muted">{new Date(h.created_at).toLocaleDateString()}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">No ranked matches yet.</p>
        )}
      </section>

      {isMe && (
        <section className="flex flex-col gap-3" data-testid="solo-history">
          <h2 className="flex items-baseline justify-between text-lg">
            Your solo history <Link className="text-sm link" href="/stats">All your stats →</Link>
          </h2>
          <p className="text-xs text-muted">Only you can see this.</p>
          {solos && solos.length > 0 ? (
            <ul className="font-mono text-sm">
              {solos.map((s) => (
                <li key={s.id} className="flex justify-between border-b border-line py-1">
                  <span>{s.time_ms != null ? formatTime(s.time_ms) : "DNF"}</span>
                  <span className="text-muted">{s.qtm} qtm · {(s.tps ?? 0).toFixed(2)} tps</span>
                  <span className="text-muted">{new Date(s.created_at).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No saved solo solves yet. Solve on the Solo page while signed in.</p>
          )}
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-mono text-xl">{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}
