"use client";

// LiveRoomTransport (docs/ARCHITECTURE.md § 6) over a *private* Supabase Realtime
// channel `room:{code}`. Members receive server broadcasts and share Presence;
// clients never send broadcasts (realtime.messages policies forbid it).
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { LogEntry } from "@/engine";

export interface PresenceState {
  user_id: string;
  name: string;
  ready: boolean;
  connected_at: number;
}

export interface RoomEvents {
  round_start: { round_id: string; round_no: number; starts_at: string };
  player_finished: { round_no: number; user_id: string };
  round_result: {
    round_no: number;
    winner: string | null;
    scramble: string | null;
    results: { user_id: string; time_ms: number | null; dnf: boolean; qtm: number; moves: LogEntry[] }[];
  };
  match_result: { rounds: number; wins: Record<string, number>; averages: Record<string, number | "DNF" | null> | null; winner: string | null };
  rematch: { new_code: string };
}
type EventName = keyof RoomEvents;
const EVENTS: EventName[] = ["round_start", "player_finished", "round_result", "match_result", "rematch"];

export interface LiveRoomTransport {
  join(code: string, me: PresenceState): Promise<void>;
  setReady(ready: boolean): Promise<void>;
  on<E extends EventName>(e: E, h: (p: RoomEvents[E]) => void): () => void;
  onPresence(h: (list: PresenceState[]) => void): () => void;
  presence(): PresenceState[];
  /** ms, client clock − server clock. */
  serverTimeOffset(): number;
  leave(): Promise<void>;
}

/** Client − server clock offset from GET /api/time, using the fastest of a few round trips. */
export async function measureServerOffset(samples = 3): Promise<number> {
  let best = { rtt: Infinity, offset: 0 };
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now();
    const res = await fetch("/api/time", { cache: "no-store" });
    const { now } = (await res.json()) as { now: number };
    const t1 = Date.now();
    if (t1 - t0 < best.rtt) best = { rtt: t1 - t0, offset: (t0 + t1) / 2 - now };
  }
  return best.offset;
}

export class SupabaseRoomTransport implements LiveRoomTransport {
  private channel: RealtimeChannel | null = null;
  private me: PresenceState | null = null;
  private offset = 0;
  private list: PresenceState[] = [];
  private handlers = new Map<EventName, Set<(p: unknown) => void>>();
  private presenceHandlers = new Set<(list: PresenceState[]) => void>();

  constructor(private readonly supabase: SupabaseClient) {}

  async join(code: string, me: PresenceState): Promise<void> {
    this.me = me;
    this.offset = await measureServerOffset();
    await this.supabase.realtime.setAuth(); // private channels authorize with the user's JWT
    const channel = this.supabase.channel(`room:${code}`, {
      config: { private: true, broadcast: { self: false, ack: true }, presence: { key: me.user_id } },
    });
    for (const e of EVENTS) {
      channel.on("broadcast", { event: e }, ({ payload }) => this.handlers.get(e)?.forEach((h) => h(payload)));
    }
    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState<PresenceState>();
      this.list = Object.values(state).map((metas) => metas[metas.length - 1]);
      this.presenceHandlers.forEach((h) => h(this.list));
    });
    await new Promise<void>((resolve, reject) => {
      channel.subscribe((status, err) => {
        if (status === "SUBSCRIBED") resolve();
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(err ?? new Error(status));
      });
    });
    this.channel = channel;
    await channel.track(me);
  }

  async setReady(ready: boolean): Promise<void> {
    if (!this.channel || !this.me) return;
    this.me = { ...this.me, ready };
    await this.channel.track(this.me);
  }

  on<E extends EventName>(e: E, h: (p: RoomEvents[E]) => void): () => void {
    const set = this.handlers.get(e) ?? new Set();
    set.add(h as (p: unknown) => void);
    this.handlers.set(e, set);
    return () => set.delete(h as (p: unknown) => void);
  }

  onPresence(h: (list: PresenceState[]) => void): () => void {
    this.presenceHandlers.add(h);
    return () => this.presenceHandlers.delete(h);
  }

  presence(): PresenceState[] {
    return this.list;
  }

  serverTimeOffset(): number {
    return this.offset;
  }

  async leave(): Promise<void> {
    if (!this.channel) return;
    await this.channel.untrack().catch(() => undefined);
    await this.supabase.removeChannel(this.channel);
    this.channel = null;
  }
}
