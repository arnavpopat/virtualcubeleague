"use client";

// Side-by-side replay of move logs on the same scramble (docs/ARCHITECTURE.md § 7):
// two CubeRenderers driven by one clock, with play/pause, 0.5x/1x/2x and a scrubber.
// Opens on the final position; Play from the end restarts from the scramble.
import { type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { type CubeState, type LogEntry, applyScramble } from "@/engine";
import { formatTime } from "@/lib/format";
import { countAt, duration, stateAfter } from "@/lib/replay/timeline";
import type { Settings } from "@/lib/settings";
import { CubeRenderer } from "@/renderer/CubeRenderer";
import { btn, pill } from "@/components/ui";

export interface ReplayPlayer {
  label: string;
  moves: LogEntry[];
  dnf: boolean;
}

/** For pages that move the replay from outside (the Move log: click a move to see it). */
export interface ReplayHandle {
  /** Pause and show the position at `time` ms, scrolling the replay into view. */
  seek(time: number): void;
}

const LEAD_IN_MS = 400; // show the scrambled cube briefly before the first turn
const RATES = [0.5, 1, 2] as const;

/** Identifies the solves themselves, so new objects for the same solves don't rebuild the replay. */
function signature(scramble: string, players: ReplayPlayer[]): string {
  return [scramble, ...players.map((p) => `${p.dnf ? 1 : 0}:${p.moves.length}:${p.moves.at(-1)?.t ?? 0}:${p.moves.at(-1)?.m ?? ""}`)].join("|");
}

export function Replay({ scramble, players: given, settings, ref }: { scramble: string; players: ReplayPlayer[]; settings: Settings; ref?: Ref<ReplayHandle> }) {
  // Parents re-render with fresh objects for the same solves (a match page polls with
  // router.refresh while it waits). Keep the first ones until the solves really change, or
  // the renderers are rebuilt mid-playback and both cubes jump to the end.
  const sig = signature(scramble, given);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const players = useMemo(() => given, [sig]);
  const section = useRef<HTMLElement>(null);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const renderers = useRef<CubeRenderer[]>([]);
  const applied = useRef<number[]>([]);
  const start = useRef<CubeState | null>(null);
  const clock = useRef({ t: 0, playing: false, rate: 1, last: 0, raf: 0 });
  const end = duration(players.map((p) => p.moves));

  const [t, setT] = useState(end);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState<number>(1);

  const seek = useCallback((time: number) => {
    clock.current.t = time;
    players.forEach((p, i) => {
      const n = countAt(p.moves, time);
      renderers.current[i]?.setState(stateAfter(start.current!, p.moves, n));
      applied.current[i] = n;
    });
    setT(time);
  }, [players]);

  useEffect(() => {
    start.current = applyScramble(scramble);
    renderers.current = players.map((p, i) => {
      const n = p.moves.length;
      applied.current[i] = n;
      return new CubeRenderer(canvases.current[i]!, stateAfter(start.current!, p.moves, n), {
        animationMs: settings.animationMs,
        colors: settings.colors,
      });
    });
    const c = clock.current;
    c.t = end;
    // New solves: start over on their final position, stopped.
    setPlaying(false);
    setT(end);
    return () => {
      c.playing = false;
      cancelAnimationFrame(c.raf);
      renderers.current.forEach((r) => r.dispose());
      renderers.current = [];
    };
    // Renderers are built once per replay; settings changes apply below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scramble, players]);

  useEffect(() => {
    renderers.current.forEach((r) => {
      r.setAnimationMs(settings.animationMs);
      r.setColors(settings.colors);
    });
  }, [settings]);

  const tick = useCallback((now: number) => {
    const c = clock.current;
    if (!c.playing) return;
    c.t = Math.min(end, c.t + (now - c.last) * c.rate);
    c.last = now;
    players.forEach((p, i) => {
      const n = countAt(p.moves, c.t);
      for (let k = applied.current[i]; k < n; k++) renderers.current[i]?.enqueue(p.moves[k].m);
      applied.current[i] = n;
    });
    setT(c.t);
    if (c.t >= end) {
      c.playing = false;
      setPlaying(false);
      return;
    }
    c.raf = requestAnimationFrame(tick);
  }, [end, players]);

  const play = () => {
    const c = clock.current;
    if (c.t >= end) seek(-LEAD_IN_MS);
    c.playing = true;
    c.last = performance.now();
    setPlaying(true);
    c.raf = requestAnimationFrame(tick);
  };

  const pause = () => {
    clock.current.playing = false;
    cancelAnimationFrame(clock.current.raf);
    setPlaying(false);
  };

  useImperativeHandle(ref, () => ({
    seek(time: number) {
      pause();
      seek(time);
      section.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
  }));

  const changeRate = (r: number) => {
    clock.current.rate = r;
    setRate(r);
  };

  const state = playing ? "playing" : t >= end ? "ended" : "paused";
  return (
    <section ref={section} className="flex w-full flex-col gap-4" data-testid="replay" data-state={state}>
      <div className={`grid gap-4 ${players.length > 1 ? "grid-cols-2" : "grid-cols-1 justify-items-center"}`}>
        {players.map((p, i) => {
          // Whole ms, like the official time (verify() rounds), so the end readouts match it.
          const last = p.moves.length ? Math.round(p.moves[p.moves.length - 1].t) : 0;
          return (
            <div key={i} className="flex flex-col items-center gap-2">
              <span className="text-sm text-muted">{given[i]?.label ?? p.label}</span>
              <canvas ref={(el) => { canvases.current[i] = el; }} className="aspect-square w-full max-w-[320px]" aria-label={`${p.label}'s cube`} />
              <span className="font-mono text-2xl tabular-nums" data-testid={`replay-time-${i}`}>
                {p.dnf ? "DNF" : formatTime(Math.max(0, Math.min(Math.round(t), last)))}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <button
          onClick={playing ? pause : play} data-testid="replay-play"
          className={btn("secondary", "sm", "w-24")}
        >
          {playing ? "Pause" : t >= end ? "Replay" : "Play"}
        </button>
        <input
          type="range" min={-LEAD_IN_MS} max={end} step={10} value={Math.round(t)} aria-label="Replay position"
          onChange={(e) => { pause(); seek(Number(e.target.value)); }}
          className="w-56 accent-[var(--accent)]"
        />
        <div className="flex gap-1" role="group" aria-label="Playback speed">
          {RATES.map((r) => (
            <button
              key={r} onClick={() => changeRate(r)} aria-pressed={rate === r}
              className={pill(rate === r, "px-3 py-1")}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
