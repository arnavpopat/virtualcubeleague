"use client";

// Landing-page demo: a cube that solves itself on a loop. Each round shows a
// scramble, turns it solved with a running timer, holds, then moves on.
// Reduced motion: a still, solved cube.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { applyScramble, solved } from "@/engine";
import { formatTime } from "@/lib/format";
import { useSettings } from "@/lib/useSettings";
import { CubeRenderer } from "@/renderer/CubeRenderer";
import { DEMO_SCRAMBLES, demoSolve } from "./demoSolve";

type Phase = "scrambled" | "solving" | "solved" | "still";

const ANIMATION_MS = 130;
const SHOW_SCRAMBLE_MS = 1100;
const HOLD_SOLVED_MS = 2200;

export default function DemoCube() {
  const { settings } = useSettings();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<CubeRenderer | null>(null);
  const time = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<Phase>("scrambled");

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const r = new CubeRenderer(canvas.current!, still ? solved() : applyScramble(DEMO_SCRAMBLES[0]), { animationMs: ANIMATION_MS });
    renderer.current = r;
    if (still) {
      setPhase("still");
      return () => r.dispose();
    }

    let timer = 0;
    let clock = 0;
    let stopped = false;
    // Waits `ms`, then keeps waiting while the tab is hidden, so a round never runs unseen.
    const wait = (ms: number) => new Promise<void>((done) => {
      const go = () => { timer = window.setTimeout(() => (stopped ? undefined : document.hidden ? go() : done()), ms); };
      go();
    });
    const showTime = (ms: number) => { if (time.current) time.current.textContent = formatTime(ms); };

    (async () => {
      for (let round = 0; !stopped; round++) {
        const scramble = DEMO_SCRAMBLES[round % DEMO_SCRAMBLES.length];
        r.setState(applyScramble(scramble));
        showTime(0);
        setPhase("scrambled");
        await wait(SHOW_SCRAMBLE_MS);
        if (stopped) return;

        setPhase("solving");
        const start = performance.now();
        clock = window.setInterval(() => showTime(performance.now() - start), 47);
        for (const step of demoSolve(scramble)) {
          await wait(step.delay);
          if (stopped) return;
          r.enqueue(step.move);
        }
        await wait(ANIMATION_MS);
        window.clearInterval(clock);
        showTime(performance.now() - start);
        setPhase("solved");
        await wait(HOLD_SOLVED_MS);
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(clock);
      r.dispose();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.setColors(settings.colors);
  }, [settings.colors]);

  return (
    <div className="flex flex-col items-center gap-3" data-testid="demo-cube" data-state={phase}>
      <canvas ref={canvas} className="aspect-square w-full max-w-[480px]" aria-label="A cube solving itself" />
      {phase !== "still" && (
        <span
          className={`font-mono text-3xl tabular-nums transition-colors duration-300 ${phase === "solved" ? "text-success" : phase === "solving" ? "text-fg" : "text-muted"}`}
          aria-hidden
        >
          <span ref={time}>0.00</span>
        </span>
      )}
      <p className="text-xs text-muted">
        Every turn is one keypress. <Link href="/solo" className="link">Try it in Solo practice</Link>
      </p>
    </div>
  );
}
