"use client";

// Live private room (docs/SPEC.md § 2.3, docs/ARCHITECTURE.md § 3.4):
// lobby → synced countdown → race (own cube only) → round result + replay →
// next round or match result → rematch. Server state is the truth: ready flags
// and results come from the database (polled), Realtime carries server
// broadcasts and Presence (online / disconnect detection).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Replay, type ReplayPlayer } from "@/components/Replay";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { type RoundDetail, loadRoundResults } from "@/lib/live/rounds";
import { type Format, scoreMatch } from "@/lib/live/scoring";
import { type RoomEvents, SupabaseRoomTransport } from "@/lib/live/transport";
import { submitWithRetry } from "@/lib/ranked/pending";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { createClient } from "@/lib/supabase/client";
import { useKeyboardBlocked } from "@/lib/keyboardRequired";
import { useHydrated } from "@/lib/useHydrated";
import { useSettings } from "@/lib/useSettings";
import { useUser } from "@/lib/useUser";
import { type RoomPlayer, RoomPlayers } from "./RoomPlayers";
import { RoomScoreboard } from "./RoomScoreboard";

interface Room {
  id: string;
  code: string;
  host: string;
  format: Format;
  status: "lobby" | "racing" | "finished" | "expired";
}
interface ActiveRound {
  round_id: string;
  round_no: number;
  starts_at: string;
}

const FORMAT_LABEL: Record<Format, string> = { single: "Single solve", bo3: "Best of 3", ao5: "Average of 5" };
const JOIN_ERRORS: Record<string, string> = {
  "room not found": "This room doesn't exist or has expired.",
  "room closed": "This match has already started.",
  "room full": "This room is full.",
};
const INSPECTION_MS = 15_000;
const LOBBY_POLL_MS = 2000;
const RACE_POLL_MS = 4000;
const HEARTBEAT_MS = 10_000;
const DISCONNECT_GRACE_MS = 30_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function RoomClient({ code }: { code: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const user = useUser();
  const me = user?.id;
  const { settings } = useSettings();
  const hydrated = useHydrated();
  const keyboardBlocked = useKeyboardBlocked();
  const surface = useRef<SolveSurfaceHandle>(null);
  const transport = useRef<SupabaseRoomTransport | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [rounds, setRounds] = useState<RoundDetail[]>([]);
  const [active, setActive] = useState<ActiveRound | null>(null);
  const [finished, setFinished] = useState<string[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const [solvePhase, setSolvePhase] = useState<SolvePhase>("idle");
  const [submitState, setSubmitState] = useState<"submitting" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [scramble, setScramble] = useState("");
  const [connected, setConnected] = useState(false);

  const activeRef = useRef<ActiveRound | null>(null);
  const participantRef = useRef<string | null>(null);
  const finishedRef = useRef<string[]>([]);
  finishedRef.current = finished;

  const serverNow = () => Date.now() - (transport.current?.serverTimeOffset() ?? 0);

  // ---- database state ----
  const refresh = useCallback(async (): Promise<Room | null> => {
    const { data: r } = await supabase.from("rooms").select("id, code, host, format, status").eq("code", code).maybeSingle();
    if (!r) return null;
    const [{ data: rp }, results] = await Promise.all([
      supabase.from("room_players").select("user_id, ready").eq("room_id", r.id),
      loadRoundResults(supabase, r.id),
    ]);
    const ids = (rp ?? []).map((p) => p.user_id);
    const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, username").in("id", ids) : { data: [] };
    setRoom(r as Room);
    setPlayers((rp ?? []).map((p) => ({
      user_id: p.user_id,
      ready: p.ready,
      name: profiles?.find((x) => x.id === p.user_id)?.username ?? "Guest",
    })));
    setRounds(results);
    const a = activeRef.current;
    if (a && results.some((x) => x.round_no === a.round_no)) {
      activeRef.current = null;
      setActive(null);
    } else if (!a && r.status === "racing") {
      // A round is running but we never got its round_start (joined late, missed the
      // broadcast, reloaded): pick it up. Rows are visible once starts_at has passed.
      const { data: open } = await supabase
        .from("room_rounds").select("id, round_no, starts_at")
        .eq("room_id", r.id).is("resolved_at", null).order("round_no", { ascending: false }).limit(1).maybeSingle();
      if (open) void handlers.current.startRound({ round_id: open.id, round_no: open.round_no, starts_at: open.starts_at }, true);
    }
    return r as Room;
  }, [supabase, code]);

  // ---- a round: countdown → reveal at starts_at → solve ----
  const startRound = useCallback(async (r: ActiveRound, rejoin = false) => {
    if (!me || activeRef.current?.round_id === r.round_id) return;
    activeRef.current = r;
    setActive(r);
    setScramble("");
    setFinished([]);
    setSubmitState(null);
    setPlayers((ps) => ps.map((p) => ({ ...p, ready: false })));
    void transport.current?.setReady(false);

    const { data: part } = await supabase
      .from("participants").select("id, finished_at").eq("room_round_id", r.round_id).eq("user_id", me).maybeSingle();
    participantRef.current = part?.id ?? null;
    if (!part) return;
    if (part.finished_at) {
      setFinished((f) => [...new Set([...f, me])]);
      return;
    }
    const startsAt = Date.parse(r.starts_at);
    if (rejoin && serverNow() - startsAt > INSPECTION_MS) {
      // Came back after inspection ended: the solve is gone, so it's a DNF (as the server would rule).
      void submit({ participant_id: part.id, dnf: true });
      return;
    }
    await sleep(Math.max(0, startsAt - serverNow()));
    let scramble: string | null = null;
    for (let i = 0; i < 100 && !scramble && activeRef.current?.round_id === r.round_id; i++) {
      const { data, error: e } = await supabase.rpc("room_round_scramble", { p_round: r.round_id });
      if (data) scramble = data;
      else if (e?.message.includes("too early")) await sleep(50);
      else break;
    }
    if (!scramble || activeRef.current?.round_id !== r.round_id) return;
    setScramble(scramble);
    // Inspection runs from starts_at for everyone, even if the scramble arrived a little late.
    surface.current?.start(scramble, performance.now() - (serverNow() - startsAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, me]);

  const submit = useCallback(async (p: Parameters<typeof submitWithRetry>[0]) => {
    setSubmitState("submitting");
    const out = await submitWithRetry(p);
    const ok = (out.status >= 200 && out.status < 300) || out.status === 409;
    setSubmitState(ok ? null : "failed");
    if (ok && me) setFinished((f) => [...new Set([...f, me])]);
  }, [me]);

  const onFinish = useCallback((res: SolveResult) => {
    const pid = participantRef.current;
    if (!pid) return;
    void submit(res.dnf ? { participant_id: pid, dnf: true } : { participant_id: pid, moves: res.log, inspection_ms: res.inspection_ms });
  }, [submit]);

  // Event handlers read the latest callbacks through a ref (the channel outlives renders).
  const handlers = useRef({ refresh, startRound });
  useEffect(() => {
    handlers.current = { refresh, startRound };
  }, [refresh, startRound]);

  // ---- join: RPC membership, then the private channel ----
  // Keyed on the user *id*: Supabase hands out a new user object on token refresh,
  // and re-joining the same channel topic mid-round fails.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { error: je } = await supabase.rpc("room_join", { p_code: code });
      if (cancelled) return;
      if (je) {
        setError(JOIN_ERRORS[je.message] ?? "Couldn't join this room.");
        return;
      }
      const { data: prof } = await supabase.from("profiles").select("username").eq("id", userId).maybeSingle();
      const t = new SupabaseRoomTransport(supabase);
      transport.current = t;
      t.on("round_start", (p: RoomEvents["round_start"]) => void handlers.current.startRound(p));
      t.on("player_finished", (p) => {
        if (p.round_no === activeRef.current?.round_no) setFinished((f) => [...new Set([...f, p.user_id])]);
      });
      t.on("round_result", () => void handlers.current.refresh());
      t.on("match_result", () => void handlers.current.refresh());
      t.on("rematch", (p) => router.push(`/r/${p.new_code}`));
      t.onPresence((list) => setOnline(list.map((p) => p.user_id)));
      try {
        await t.join(code, { user_id: userId, name: prof?.username ?? "Guest", ready: false, connected_at: Date.now() });
      } catch {
        if (!cancelled) setError("Couldn't connect to the room. Refresh to try again.");
        return;
      }
      if (cancelled) return;
      setConnected(true);
      await handlers.current.refresh(); // also picks up a round already in progress
    })();
    return () => {
      cancelled = true;
      setConnected(false);
      void transport.current?.leave();
      transport.current = null;
    };
  }, [userId, supabase, code, router]);

  // ---- polling: ready flags in the lobby; results mid-race (covers the timeout job, which can't broadcast) ----
  useEffect(() => {
    if (!room || room.status === "expired") return;
    const id = setInterval(() => {
      if (!document.hidden) void refresh();
    }, active ? RACE_POLL_MS : LOBBY_POLL_MS);
    return () => clearInterval(id);
  }, [room, active, refresh]);

  // ---- heartbeat while a round is on ----
  useEffect(() => {
    if (!active) return;
    const beat = () => void supabase.rpc("room_heartbeat", { p_code: code });
    beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [active, supabase, code]);

  // ---- opponent vanished mid-round: after 30s, ask the server to DNF them ----
  // Keyed on the round and the opponent's id: `players` is rebuilt by every poll,
  // which used to restart the 30s timer forever.
  const opp = players.find((p) => p.user_id !== me)?.user_id;
  const roundNo = active?.round_no;
  useEffect(() => {
    if (roundNo === undefined || !opp) return;
    let absentSince: number | null = null;
    let inFlight = false;
    const id = setInterval(async () => {
      if (finishedRef.current.includes(opp)) return;
      if (transport.current?.presence().some((p) => p.user_id === opp)) {
        absentSince = null;
        return;
      }
      absentSince ??= Date.now();
      if (inFlight || Date.now() - absentSince < DISCONNECT_GRACE_MS) return;
      inFlight = true;
      await fetch("/api/room/forfeit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, round_no: roundNo, user_id: opp }),
      }).catch(() => null);
      inFlight = false; // 409 "still connected" (stale presence) → keep checking
    }, 2000);
    return () => clearInterval(id);
  }, [roundNo, opp, code]);

  // ---- countdown display ----
  const startsAtMs = active ? Date.parse(active.starts_at) : 0;
  const counting = active !== null && now < startsAtMs + (transport.current?.serverTimeOffset() ?? 0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    const stop = setTimeout(() => clearInterval(id), Math.max(0, Date.parse(active.starts_at) - serverNow()) + 500);
    return () => {
      clearInterval(id);
      clearTimeout(stop);
    };
  }, [active]);

  // ---- actions ----
  const myReady = players.find((p) => p.user_id === me)?.ready ?? false;
  const toggleReady = async () => {
    setBusy(true);
    const { data: allReady, error: e } = await supabase.rpc("room_ready", { p_code: code, p_ready: !myReady });
    setBusy(false);
    if (e) {
      setError(e.message === "room not in lobby" ? null : "Couldn't update ready.");
      return;
    }
    setPlayers((ps) => ps.map((p) => (p.user_id === me ? { ...p, ready: !myReady } : p)));
    void transport.current?.setReady(!myReady);
    if (allReady) await fetch("/api/room/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
  };

  const setFormat = async (f: Format) => {
    const { error: e } = await supabase.rpc("room_set_format", { p_code: code, p_format: f });
    if (!e) void refresh();
  };

  const rematch = async () => {
    setBusy(true);
    const res = await fetch("/api/room/rematch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    if (body.code) router.push(`/r/${body.code}`);
    else setBusy(false);
  };

  const copyLink = () => void navigator.clipboard?.writeText(`${location.origin}/r/${code}`);

  // ---- derived ----
  const ids = players.map((p) => p.user_id);
  const score = room ? scoreMatch(room.format, ids, rounds) : null;
  const last = rounds.length ? rounds[rounds.length - 1] : null;
  const matchOver = room?.status === "finished";
  const inLobby = !active && room?.status === "lobby";
  const ordered = useMemo(
    () => [...players].sort((a, b) => (a.user_id === me ? -1 : b.user_id === me ? 1 : 0)),
    [players, me],
  );
  const replayPlayers = useMemo<ReplayPlayer[]>(() => (last ? ordered.map((p) => ({
    label: p.user_id === me ? "you" : p.name,
    moves: last.moves[p.user_id] ?? [],
    dnf: last.results.find((x) => x.user_id === p.user_id)?.dnf ?? true,
  })) : []), [last, ordered, me]);

  // ---- render ----
  if (user === undefined) return <div className="p-10 text-center text-neutral-500">Loading…</div>;
  if (user === null) {
    return (
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="text-2xl font-semibold">Live room {code}</h1>
        <p className="text-neutral-500">Sign in, or jump in as a guest. Live rooms are unrated.</p>
        <button
          className="w-full rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black"
          disabled={!hydrated} data-testid="join-guest"
          onClick={async () => {
            const { error: e } = await supabase.auth.signInAnonymously();
            if (e) setError("Guest sign-in is unavailable. Sign in with email instead.");
          }}
        >
          Join as guest
        </button>
        <Link className="underline" href={`/login?next=/r/${code}`}>Sign in with email</Link>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    );
  }
  if (error && !room) return <div className="mx-auto max-w-md px-4 py-20 text-center" data-testid="room-error">{error}</div>;

  const winnerName = (uid: string | null | undefined) => (uid === me ? "You" : players.find((p) => p.user_id === uid)?.name ?? "?");

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[1fr_300px]" data-testid="room" data-status={room?.status ?? "loading"}>
      <section className="flex flex-col items-center gap-4">
        <header className="flex flex-wrap items-center justify-center gap-3 text-sm">
          <span className="font-mono text-lg">{code}</span>
          <span className="text-neutral-500">{room ? FORMAT_LABEL[room.format] : ""} · unrated</span>
          <button className="underline" onClick={copyLink}>Copy invite link</button>
        </header>

        <p className="min-h-6 text-center font-mono text-sm text-neutral-500" data-testid="scramble">{active ? scramble : ""}</p>
        <div className="relative w-full">
          <SolveSurface ref={surface} settings={settings} onPhase={setSolvePhase} onFinish={onFinish} timer="right" />
          {counting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" data-testid="countdown">
              <span className="font-mono text-8xl font-semibold drop-shadow">
                {Math.max(1, Math.ceil((startsAtMs - serverNow()) / 1000))}
              </span>
            </div>
          )}
        </div>

        <p className="min-h-5 text-sm text-neutral-500" data-testid="room-phase" data-phase={active ? (counting ? "countdown" : solvePhase) : inLobby ? "lobby" : matchOver ? "finished" : "between"}>
          {active && !counting && solvePhase === "inspecting" && "Inspecting. Your timer starts on your first turn."}
          {active && solvePhase === "solving" && "Solving…"}
          {active && solvePhase === "done" && (submitState === "submitting" ? "Submitting…" : "Waiting for your opponent…")}
          {submitState === "failed" && "Couldn't submit your solve."}
          {inLobby && players.length < 2 && "Send the invite link to a friend."}
          {inLobby && players.length === 2 && (rounds.length ? "Ready up for the next round." : "Both players ready up to start.")}
        </p>

        {inLobby && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {room?.host === me && rounds.length === 0 && (
              <select
                aria-label="Format" value={room?.format} data-testid="format"
                onChange={(e) => void setFormat(e.target.value as Format)}
                className="rounded border border-neutral-500/40 bg-transparent px-2 py-2 text-sm"
              >
                {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => <option key={f} value={f}>{FORMAT_LABEL[f]}</option>)}
              </select>
            )}
            <button
              onClick={toggleReady} disabled={busy || !hydrated || !connected || keyboardBlocked || players.length < 2} data-testid="ready"
              className={`rounded-lg px-8 py-3 font-semibold disabled:opacity-50 ${myReady ? "border border-neutral-500/40" : "bg-neutral-900 text-white dark:bg-white dark:text-black"}`}
            >
              {myReady ? "Not ready" : "Ready"}
            </button>
          </div>
        )}

        {!active && last && (
          <div className="flex w-full flex-col items-center gap-3" data-testid="round-result">
            <p className="text-xl font-semibold">
              {matchOver
                ? score?.winner ? `${winnerName(score.winner)} won the match` : "The match is a draw"
                : `Round ${last.round_no}: ${last.winner ? `${winnerName(last.winner)} won` : "draw"}`}
            </p>
            {last.scramble && <Replay scramble={last.scramble} players={replayPlayers} settings={settings} />}
          </div>
        )}

        {matchOver && (
          <div className="flex flex-col items-center gap-2">
            <button onClick={rematch} disabled={busy || !hydrated} data-testid="rematch" className="rounded-lg bg-neutral-900 px-8 py-3 font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-black">
              Rematch
            </button>
            {user.is_anonymous && (
              <p className="text-sm text-neutral-500">
                Playing as a guest. <Link className="underline" href="/login?next=/ranked">Create an account</Link> to play ranked.
              </p>
            )}
          </div>
        )}
        {error && room && <p className="text-sm text-red-500">{error}</p>}
      </section>

      <aside className="flex flex-col gap-6">
        <RoomPlayers
          players={ordered} me={me} host={room?.host} online={online} racing={active !== null}
          finished={finished} wins={score?.wins ?? {}} showWins={room?.format === "bo3"}
        />
        {score && <RoomScoreboard players={ordered} rounds={rounds} score={score} />}
      </aside>
    </div>
  );
}
