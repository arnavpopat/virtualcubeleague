"use client";

// The one solve component shared by all modes (docs/ARCHITECTURE.md § 5).
// Mounts the canvas and timer; everything per-keypress lives in SolveSession.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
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
}

export function SolveSurface({ ref, settings, freePlay = false, onPhase, onFinish, timer = "below", requireKeyboard = true }: Props) {
  const blocked = useKeyboardBlocked();
  const [help, setHelp] = useState(false);
  const phaseRef = useRef<SolvePhase>("idle");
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
      onPhase: (p) => {
        phaseRef.current = p;
        callbacks.current.onPhase?.(p);
      },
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
    start: (scramble, revealAt) => sessionRef.current?.start(scramble, revealAt),
    startFrom: (state, done, inspect) => sessionRef.current?.startFrom(state, done, inspect),
    reset: () => sessionRef.current?.reset(),
  }), []);

  return (
    <div className={`relative flex w-full flex-col items-center gap-4 ${timer === "right" ? "md:flex-row md:justify-center md:gap-10" : ""}`}>
      <div className="relative aspect-square w-full max-w-[520px]">
        <canvas ref={canvasRef} className="h-full w-full touch-none" aria-label="Cube" />
        {requireKeyboard && blocked && <KeyboardRequired />}
      </div>
      <div
        ref={timerRef} aria-live="off" data-testid="timer"
        className={`font-mono text-6xl tabular-nums ${timer === "right" ? "md:w-56 md:shrink-0" : ""} ${timer === "none" ? "hidden" : ""}`}
      />
      <DevOverlay sessionRef={sessionRef} />
      {help && <KeyHelp keymap={keymapOf(settings)} onClose={() => setHelp(false)} />}
    </div>
  );
}
