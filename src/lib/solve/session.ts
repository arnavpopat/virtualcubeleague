// A solve, outside React (docs/CUBE_ENGINE.md § 7, § 9): one window keydown
// listener → engine (synchronously) → renderer. The timer text is written from
// the rAF loop. React only mounts the canvas and receives onFinish.
import {
  type CubeState, type Keymap, type LogEntry, type Move,
  DEFAULT_KEYMAP, applyInPlace, applyScramble, isRotation, isSolved, moveForKey, solved, toFacelets,
} from "@/engine";
import { CubeRenderer } from "@/renderer/CubeRenderer";
import { formatTime } from "@/lib/format";
import { PerfStats } from "./perf";

export type SolvePhase = "idle" | "inspecting" | "solving" | "done";

export const INSPECTION_MS = 15_000;

export interface SolveResult {
  scramble: string;
  /** First turn at t = 0; inspection rotations come before it, also at t = 0. Empty on an inspection DNF. */
  log: LogEntry[];
  /** Reveal → first move. Display only; the server measures inspection itself. */
  inspection_ms: number;
  /** For display only; the official time comes from the log. */
  client_time_ms: number;
  dnf: boolean;
}

export interface SolveSessionOptions {
  canvas: HTMLCanvasElement;
  timerEl?: HTMLElement | null;
  keymap?: Keymap;
  animationMs?: number;
  colors?: readonly string[];
  inspectionMs?: number;
  /** Let the player turn the cube freely while idle (untimed). */
  freePlay?: boolean;
  onPhase?: (phase: SolvePhase) => void;
  onFinish?: (result: SolveResult) => void;
}

export class SolveSession {
  readonly perf = new PerfStats();
  private readonly renderer: CubeRenderer;
  private readonly state: CubeState = solved();
  private readonly scratch = new Uint8Array(54);
  private readonly log: LogEntry[] = [];

  private keymap: Keymap;
  private phase: SolvePhase = "idle";
  private scramble = "";
  private revealAt = 0;
  private firstMoveAt = 0;
  private lastText = "";
  private readonly inspectionMs: number;
  /** Trainer drills: no inspection countdown (the timer starts on the first turn). */
  private countdown = true;
  /** Trainer drills: when the case counts as done (default: the whole cube solved). */
  private isDone: (s: CubeState) => boolean = isSolved;

  constructor(private readonly opts: SolveSessionOptions) {
    this.keymap = opts.keymap ?? DEFAULT_KEYMAP;
    this.inspectionMs = opts.inspectionMs ?? INSPECTION_MS;
    this.renderer = new CubeRenderer(opts.canvas, this.state, {
      animationMs: opts.animationMs,
      colors: opts.colors,
      onFrame: this.onFrame,
    });
    window.addEventListener("keydown", this.onKeyDown);
    this.setText("0.00");
  }

  get currentPhase(): SolvePhase {
    return this.phase;
  }

  /** 54-char facelet string of the engine state (tests / debugging). */
  facelets(): string {
    return toFacelets(this.state);
  }

  /** Reveal a scramble and start the inspection countdown. */
  start(scramble: string, revealAt = performance.now()): void {
    this.state.set(applyScramble(scramble));
    this.countdown = true;
    this.isDone = isSolved;
    this.scramble = scramble;
    this.revealAt = revealAt;
    this.log.length = 0;
    this.renderer.setState(this.state);
    this.setPhase("inspecting");
    this.renderer.setContinuous(true);
  }

  /**
   * Trainer: show a ready-made state (no animation) and time from the first turn until
   * `done(state)`. No inspection countdown unless `inspect`.
   */
  startFrom(state: CubeState, done: (s: CubeState) => boolean, inspect = false): void {
    this.state.set(state);
    this.countdown = inspect;
    this.isDone = done;
    this.scramble = "";
    this.revealAt = performance.now();
    this.log.length = 0;
    this.renderer.setState(this.state);
    this.setText(inspect ? String(this.inspectionMs / 1000) : "0.00");
    this.setPhase("inspecting");
    this.renderer.setContinuous(true);
  }

  /** Give up: end the current inspection or solve as a DNF (no-op otherwise). */
  dnf(): void {
    if (this.phase === "inspecting" || this.phase === "solving") this.finish(true, performance.now());
  }

  /** Back to a solved, idle cube. */
  reset(): void {
    this.state.set(solved());
    this.log.length = 0;
    this.renderer.setState(this.state);
    this.renderer.setContinuous(false);
    this.setText("0.00");
    this.setPhase("idle");
  }

  setKeymap(keymap: Keymap): void {
    this.keymap = keymap;
  }

  setAnimationMs(ms: number): void {
    this.renderer.setAnimationMs(ms);
  }

  setColors(colors: readonly string[]): void {
    this.renderer.setColors(colors);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    this.renderer.dispose();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (e.key === "?") return; // Shift+/ opens the key cheat sheet; it must never turn the cube (/ is d')
    const move = moveForKey(this.keymap, e);
    if (move === null) return;
    e.preventDefault();
    if (this.phase === "done") return; // locked until the next start/reset
    if (this.phase === "idle" && !this.opts.freePlay) return;

    if (this.phase === "inspecting") {
      if (isRotation(move)) {
        // Looking around during inspection doesn't start the timer. The rotation
        // is still logged (at t = 0, before the first turn): the engine tracks
        // orientation, so the server's replay needs it.
        this.turn(move, e.timeStamp);
        this.log.push({ m: move, t: 0 });
        return;
      }
      this.firstMoveAt = e.timeStamp;
      this.setPhase("solving");
    }
    this.turn(move, e.timeStamp);
    if (this.phase !== "solving") return;
    this.log.push({ m: move, t: e.timeStamp - this.firstMoveAt });
    if (this.isDone(this.state)) this.finish(false, e.timeStamp);
  };

  private turn(move: Move, at: number): void {
    applyInPlace(this.state, move, this.scratch);
    this.renderer.enqueue(move);
    this.perf.input(at);
  }

  private finish(dnf: boolean, at: number): void {
    this.renderer.setContinuous(false);
    const timeMs = dnf ? 0 : at - this.firstMoveAt;
    this.setText(dnf ? "DNF" : formatTime(timeMs));
    this.setPhase("done");
    this.opts.onFinish?.({
      scramble: this.scramble,
      log: dnf ? [] : this.log.slice(),
      inspection_ms: dnf ? this.inspectionMs : Math.round(this.firstMoveAt - this.revealAt),
      client_time_ms: Math.round(timeMs),
      dnf,
    });
  }

  private onFrame = (now: number): void => {
    this.perf.frame(now, this.phase === "inspecting" || this.phase === "solving");
    if (this.phase === "inspecting" && this.countdown) {
      const left = this.inspectionMs - (performance.now() - this.revealAt);
      if (left <= 0) this.finish(true, performance.now());
      else this.setText(String(Math.ceil(left / 1000)));
    } else if (this.phase === "solving") {
      this.setText(formatTime(performance.now() - this.firstMoveAt));
    }
  };

  private setPhase(phase: SolvePhase): void {
    this.phase = phase;
    this.opts.onPhase?.(phase);
  }

  private setText(text: string): void {
    if (text === this.lastText || !this.opts.timerEl) return;
    this.lastText = text;
    this.opts.timerEl.textContent = text;
  }
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
}
