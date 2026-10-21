import { formatTime } from "@/lib/format";
import type { RoundDetail } from "@/lib/live/rounds";
import type { MatchScore } from "@/lib/live/scoring";
import type { RoomPlayer } from "./RoomPlayers";

const show = (t: number | null, dnf: boolean) => (dnf || t === null ? "DNF" : formatTime(t));

/** Per-round times (winner in bold) and, for ao5, each player's average. */
export function RoomScoreboard({ players, rounds, score }: { players: RoomPlayer[]; rounds: RoundDetail[]; score: MatchScore }) {
  if (rounds.length === 0) return null;
  return (
    <table className="w-full text-sm tabular-nums" data-testid="scoreboard">
      <thead>
        <tr className="text-left text-neutral-500">
          <th className="font-normal">Round</th>
          {players.map((p) => <th key={p.user_id} className="text-right font-mono font-normal">{p.name}</th>)}
        </tr>
      </thead>
      <tbody>
        {rounds.map((r) => (
          <tr key={r.round_no} className="border-t border-neutral-500/20">
            <td className="py-1 text-neutral-500">{r.round_no}</td>
            {players.map((p) => {
              const res = r.results.find((x) => x.user_id === p.user_id);
              return (
                <td key={p.user_id} className={`text-right font-mono ${r.winner === p.user_id ? "font-semibold" : ""}`}>
                  {res ? show(res.time_ms, res.dnf) : "–"}
                </td>
              );
            })}
          </tr>
        ))}
        {score.averages && (
          <tr className="border-t border-neutral-500/40">
            <td className="py-1 text-neutral-500">Ao5</td>
            {players.map((p) => {
              const a = score.averages![p.user_id];
              return <td key={p.user_id} className="text-right font-mono">{a === null ? "–" : a === "DNF" ? "DNF" : formatTime(a)}</td>;
            })}
          </tr>
        )}
      </tbody>
    </table>
  );
}
