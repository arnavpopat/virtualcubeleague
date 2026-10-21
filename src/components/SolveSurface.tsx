"use client";

// The one solve component shared by all modes (docs/ARCHITECTURE.md § 5).
// Mounts the canvas and timer; everything per-keypress lives in SolveSession.
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { type Settings, keymapOf } from "@/lib/settings";
import { SolveSession, type SolvePhase, type SolveResult } from "@/lib/solve/session";
import { DevOverlay } from "./DevOverlay";

export interface SolveSurfaceHandle {
  /** Reveal a scramble and start inspection. `revealAt` is a performance.now() time. */
  start(scramble: string, revealAt?: number): void;
  reset(): void;
}

interface Props {
  ref?: Ref<SolveSurfaceHandle>;
  settings: Settings;
  freePlay?: boolean;
  onPhase?: (phase: SolvePhase) => void;
  onFinish?: (result: SolveResult) => void;
  /** Where the timer sits on wide screens (it always stacks below on narrow ones). */
  timer?: "below" | "right";
}

export function SolveSurface({ ref, settings, freePlay = false, onPhase, onFinish, timer = "below" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<SolveSession | null>(null);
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
      onPhase: (p) => callbacks.current.onPhase?.(p),
      onFinish: (r) => callbacks.current.onFinish?.(r),
    });
    sessionRef.current = session;
    if (process.env.NODE_ENV !== "production") window.__vcl = session;
    return () => {
      session.dispose();
      sessionRef.current = null;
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

  useImperativeHandle(ref, () => ({
    start: (scramble, revealAt) => sessionRef.current?.start(scramble, revealAt),
    reset: () => sessionRef.current?.reset(),
  }), []);

  return (
    <div className={`relative flex w-full flex-col items-center gap-4 ${timer === "right" ? "md:flex-row md:justify-center md:gap-10" : ""}`}>
      <canvas ref={canvasRef} className="aspect-square w-full max-w-[520px] touch-none" aria-label="Cube" />
      <div
        ref={timerRef} aria-live="off" data-testid="timer"
        className={`font-mono text-6xl tabular-nums ${timer === "right" ? "md:w-56 md:shrink-0" : ""}`}
      />
      <DevOverlay sessionRef={sessionRef} />
    </div>
  );
}
