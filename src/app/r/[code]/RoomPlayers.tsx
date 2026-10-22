// Player list for a live room. Mid-race the opponent shows only Solving… /
// Finished / Disconnected: never their time or moves (docs/SPEC.md § 2.3).

export interface RoomPlayer {
  user_id: string;
  name: string;
  ready: boolean;
}

interface Props {
  players: RoomPlayer[];
  me: string | undefined;
  host: string | undefined;
  online: string[];
  racing: boolean;
  finished: string[];
  wins: Record<string, number>;
  showWins: boolean;
}

export function RoomPlayers({ players, me, host, online, racing, finished, wins, showWins }: Props) {
  return (
    <ul className="flex flex-col gap-2" data-testid="room-players">
      {players.map((p) => {
        const isOnline = online.includes(p.user_id);
        const status = racing
          ? finished.includes(p.user_id) ? "Finished" : isOnline ? "Solving…" : "Disconnected"
          : p.ready ? "Ready" : "Not ready";
        return (
          <li
            key={p.user_id}
            className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2.5 shadow-sm"
            data-testid={p.user_id === me ? "player-me" : "player-opponent"}
            data-status={status}
          >
            <span className="flex items-center gap-2">
              <span
                className={`inline-block h-2 w-2 rounded-full ${isOnline ? "bg-success" : "bg-line-strong"}`}
                aria-label={isOnline ? "online" : "offline"}
              />
              <span className="font-mono">{p.name}</span>
              {p.user_id === me && <span className="text-xs text-muted">(you)</span>}
              {p.user_id === host && <span className="text-xs text-muted">host</span>}
            </span>
            <span className="flex items-center gap-3 text-sm">
              {showWins && <span className="font-mono">{wins[p.user_id] ?? 0}</span>}
              <span className="text-muted">{status}</span>
            </span>
          </li>
        );
      })}
      {players.length < 2 && (
        <li className="rounded-xl border border-dashed border-line px-3 py-2.5 text-sm text-muted">
          Waiting for an opponent to open the link…
        </li>
      )}
    </ul>
  );
}
