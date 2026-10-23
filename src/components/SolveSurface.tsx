"use client";

// The one solve component shared by all modes (docs/ARCHITECTURE.md § 5).
// Mounts the canvas and timer; everything per-keypress lives in SolveSession.
import { type ReactNode, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { CubeState } from "@/engine";
import { useKeyboardBlocked } from "@/lib/keyboardRequired";
import { type Settings, keymapOf } from "@/lib/settings";
import { SolveSession, type SolvePhase, type SolveResult } from "@/lib/solve/session";
import { DevOverlay } from "./DevOverlay";
import { KeyHelp } from "./KeyHelp";
import { KeyboardRequired } from "./KeyboardRequired";

export interface SolveSurfaceHandle {
  /** Reveal a scramble and start inspection. `revealAt` is a performance.now() time. */
  start(scramble: string, revealAt?: number): void;
  /** Trainer: show a state and time until `done`; no inspection countdown unless `inspect`. */
  startFrom(state: CubeState, done: (s: CubeState) => boolean, inspect?: boolean): void;
  reset(): void;
}

interface Props {
  ref?: Ref<SolveSurfaceHandle>;
  settings: Settings;
  freePlay?: boolean;
  onPhase?: (phase: SolvePhase) => void;
  onFinish?: (result: SolveResult) => void;
  /** Where the timer sits on wide screens (it always stacks below on narrow ones); "none" hides it. */
  timer?: "below" | "right" | "none";
  /** Cover the cube with "desktop keyboard required" on touch-only devices (default true). */
  requireKeyboard?: boolean;
  /** Overlays (absolutely positioned over the cube and timer), e.g. a countdown. */
  children?: ReactNode;
}

export function SolveSurface({ ref, settings, freePlay = false, onPhase, onFinish, timer = "below", requireKeyboard = true, children }: Props) {
  const blocked = useKeyboardBlocked();
  const [help, setHelp] = useState(false);
  const phaseRef = useRef<SolvePhase>("idle");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<SolveSession | null>(null);
  const countdownRef = useRef(false);
  const callbacks = useRef({ onPhase, onFinish });
  const initialSettings = useRef(settings);

  useEffect(() => {
    callbacks.current = { onPhase, onFinish };
  }, [onPhase, onFinish]);

  useEffect(() => {
    const s = initialSettings.current;
    const session = new SolveSession({
      canvas: canvasRef.current as HTMLCanvasElement,
      timerEl: timerRef.current,
      keymap: keymapOf(s),
      animationMs: s.animationMs,
      colors: s.colors,
      freePlay,
      onPhase: (p) => {
        phaseRef.current = p;
        lockScroll(canvasRef.current, p === "solving" || (p === "inspecting" && countdownRef.current));
        callbacks.current.onPhase?.(p);
      },
      onFinish: (r) => callbacks.current.onFinish?.(r),
    });
    sessionRef.current = session;
    if (process.env.NODE_ENV !== "production") window.__vcl = session;
    return () => {
      session.dispose();
      sessionRef.current = null;
      lockScroll(null, false);
      if (window.__vcl === session) window.__vcl = undefined;
    };
  }, [freePlay]);

  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    session.setKeymap(keymapOf(settings));
    session.setAnimationMs(settings.animationMs);
    session.setColors(settings.colors);
  }, [settings]);

  // ? opens the key cheat sheet, except mid-solve (when it would cover the cube).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || help) return;
      if (phaseRef.current === "inspecting" || phaseRef.current === "solving") return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      e.preventDefault();
      setHelp(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [help]);

  useImperativeHandle(ref, () => ({
    start: (scramble, revealAt) => {
      countdownRef.current = true;
      sessionRef.current?.start(scramble, revealAt);
    },
    startFrom: (state, done, inspect) => {
      countdownRef.current = Boolean(inspect);
      sessionRef.current?.startFrom(state, done, inspect);
    },
    reset: () => sessionRef.current?.reset(),
  }), []);

  return (
    // Fills the height its CubeStage leaves; the cube is the largest square that fits (up to 520px).
    // Never taller than the biggest cube plus the timer, so what follows stays right under it.
    <div className={`relative flex max-h-[calc(min(520px,100vw-2rem)+4.75rem)] min-h-0 w-full flex-1 flex-col items-center justify-center gap-4 ${timer === "right" ? "md:max-h-[520px] md:flex-row md:justify-center md:gap-10" : ""}`}>
      <div className={`flex max-h-[min(520px,calc(100vw-2rem))] min-h-0 w-full flex-1 items-center justify-center [container-type:size] ${timer === "right" ? "md:max-w-[520px] md:self-stretch" : ""}`}>
        <div className="relative aspect-square w-[min(100cqw,100cqh,520px)]">
            <canvas ref={canvasRef} className="h-full w-full touch-none" aria-label="Cube" />
          {requireKeyboard && blocked && <KeyboardRequired />}
        </div>
      </div>
      <div
        ref={timerRef} aria-live="off" data-testid="timer"
        className={`font-mono text-6xl tabular-nums ${timer === "right" ? "md:w-56 md:shrink-0" : ""} ${timer === "none" ? "hidden" : ""}`}
      />
      <DevOverlay sessionRef={sessionRef} />
      {children}
      {help && <KeyHelp keymap={keymapOf(settings)} onClose={() => setHelp(false)} />}
    </div>
  );
}

/**
 * While the clock runs (or inspection counts down) the page doesn't scroll, and the cube's stage
 * is brought fully into view first.
 */
function lockScroll(canvas: HTMLCanvasElement | null, on: boolean) {
  const root = document.documentElement;
  if (on && !root.classList.contains("cube-active")) (canvas?.closest("[data-cube-stage]") ?? canvas)?.scrollIntoView({ block: "nearest" });
  root.classList.toggle("cube-active", on);
}
