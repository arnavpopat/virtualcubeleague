import type { Metadata } from "next";
import Link from "next/link";
import { SupporterBadge } from "@/components/SupporterBadge";
import { formatTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { pill } from "@/components/ui";
import { RankCell } from "./RankCell";

export const metadata: Metadata = { title: "Leaderboard · VirtualCubeLeague" };

type Tab = "all" | "weekly" | "fastest";

export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const requested = (await searchParams).tab;
  // Fastest is the default; "rating" (or the old "all") picks the rating board.
  const tab: Tab = requested === "rating" || requested === "all" ? "all" : requested === "weekly" ? "weekly" : "fastest";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl">Leaderboard</h1>
      <nav className="flex gap-2 text-sm" aria-label="Leaderboard period">
        <TabLink href="/leaderboard" active={tab === "fastest"}>Fastest</TabLink>
        <TabLink href="/leaderboard?tab=rating" active={tab === "all"}>Rating</TabLink>
        <TabLink href="/leaderboard?tab=weekly" active={tab === "weekly"}>This week</TabLink>
      </nav>
      <p className="text-sm text-muted">
        {tab === "all" && "Top 100 by rating, from everyone who has played ranked. A big ± means a rating is still settling."}
        {tab === "weekly" && "Top 100 by rating gained in the last 7 days, with at least 5 ranked matches."}
        {tab === "fastest" && "Top 100 single solves from ranked matches. Solo practice and flagged solves don't count."}
      </p>
      {tab === "all" && <AllTime me={user?.id} />}
      {tab === "weekly" && <Weekly me={user?.id} />}
      {tab === "fastest" && <Fastest me={user?.id} />}
    </div>
  );
}

function TabLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={pill(active)}
    >
      {children}
    </Link>
  );
}

async function AllTime({ me }: { me?: string }) {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("leaderboard_all_time").select("user_id, username, rating, rd, wins, losses, draws, best_single_ms, supporter");
  if (!rows?.length) return <Empty />;
  return (
    <table className="w-full text-sm tabular-nums" data-testid="leaderboard-all">
      <thead>
        <tr className="text-left text-muted">
          <th className="py-2 pr-2 font-normal">#</th>
          <th className="font-normal">Player</th>
          <th className="text-right font-normal">Rating</th>
          <th className="hidden text-right font-normal sm:table-cell">W–L–D</th>
          <th className="text-right font-normal">Best</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.user_id} className={`border-t border-line ${r.user_id === me ? "font-semibold" : ""}`}>
            <RankCell place={i + 1} />
            <td><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link>{r.supporter && <> <SupporterBadge compact /></>}</td>
            <td className="text-right font-mono">{Math.round(r.rating ?? 0)} <span className="text-muted">±{Math.round(r.rd ?? 0)}</span></td>
            <td className="hidden text-right font-mono sm:table-cell">{r.wins}–{r.losses}–{r.draws}</td>
            <td className="text-right font-mono">{r.best_single_ms != null ? formatTime(r.best_single_ms) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function Weekly({ me }: { me?: string }) {
  const supabase = await createClient();
  const { data: rows } = await supabase.from("leaderboard_weekly").select("user_id, username, rating, games, gain, supporter");
  if (!rows?.length) return <Empty />;
  return (
    <table className="w-full text-sm tabular-nums" data-testid="leaderboard-weekly">
      <thead>
        <tr className="text-left text-muted">
          <th className="py-2 pr-2 font-normal">#</th>
          <th className="font-normal">Player</th>
          <th className="text-right font-normal">Gain</th>
          <th className="text-right font-normal">Matches</th>
          <th className="text-right font-normal">Rating</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const gain = Math.round(r.gain ?? 0);
          return (
            <tr key={r.user_id} className={`border-t border-line ${r.user_id === me ? "font-semibold" : ""}`}>
              <RankCell place={i + 1} />
              <td><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link>{r.supporter && <> <SupporterBadge compact /></>}</td>
              <td className="text-right font-mono">{gain > 0 ? `+${gain}` : gain < 0 ? `−${-gain}` : "±0"}</td>
              <td className="text-right font-mono">{r.games}</td>
              <td className="text-right font-mono">{Math.round(r.rating ?? 0)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

async function Fastest({ me }: { me?: string }) {
  const supabase = await createClient();
  const { data: rows } = await supabase.from("leaderboard_fastest").select("user_id, username, best_ms, solves, supporter");
  if (!rows?.length) return <Empty />;
  return (
    <table className="w-full text-sm tabular-nums" data-testid="leaderboard-fastest">
      <thead>
        <tr className="text-left text-muted">
          <th className="py-2 pr-2 font-normal">#</th>
          <th className="font-normal">Player</th>
          <th className="text-right font-normal">Best single</th>
          <th className="text-right font-normal">Ranked solves</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.user_id} className={`border-t border-line ${r.user_id === me ? "font-semibold" : ""}`}>
            <RankCell place={i + 1} />
            <td><Link className="font-mono hover:underline" href={`/u/${r.username}`}>{r.username}</Link>{r.supporter && <> <SupporterBadge compact /></>}</td>
            <td className="text-right font-mono">{r.best_ms != null ? formatTime(r.best_ms) : "–"}</td>
            <td className="text-right font-mono">{r.solves}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Empty() {
  return <p className="py-10 text-center text-muted" data-testid="leaderboard-empty">Nobody qualifies yet. Play ranked to get on the board.</p>;
}
