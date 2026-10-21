"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { SessionStats } from "@/components/SessionStats";
import { verify } from "@/engine";
import { type Settings, DEFAULT_SETTINGS, loadSettings } from "@/lib/settings";
import { randomMoveScramble } from "@/lib/solo/scramble";
import type { SoloSolve } from "@/lib/solo/stats";
import { formatTime } from "@/lib/format";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";

const TIMES_KEY = "vcl.solo.session";

function loadTimes(): SoloSolve[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TIMES_KEY) ?? "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveTimes(times: SoloSolve[]) {
  try {
    localStorage.setItem(TIMES_KEY, JSON.stringify(times.slice(-500)));
  } catch {
    // storage blocked: session stays in memory only
  }
}

export function SoloClient() {
  const surface = useRef<SolveSurfaceHandle>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [scramble, setScramble] = useState("");
  const [times, setTimes] = useState<SoloSolve[]>([]);
  const [last, setLast] = useState<SoloSolve | null>(null);

  useEffect(() => {
    setSettings(loadSettings());
    setTimes(loadTimes());
  }, []);

  const newSolve = useCallback(() => {
    const s = randomMoveScramble();
    setScramble(s);
    setLast(null);
    surface.current?.start(s);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat && (phase === "idle" || phase === "done")) newSolve();
      } else if (e.code === "Escape") {
        surface.current?.reset();
        setScramble("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, newSolve]);

  const onFinish = useCallback((r: SolveResult) => {
    // Same computation the server uses; the client time is display-only.
    const v = r.dnf ? null : verify(r.scramble, r.log);
    const solve: SoloSolve = {
      time: v?.ok ? v.time_ms : null,
      qtm: v?.qtm ?? 0,
      tps: v?.tps ?? 0,
      scramble: r.scramble,
      at: Date.now(),
    };
    setLast(solve);
    setTimes((prev) => {
      const next = [...prev, solve];
      saveTimes(next);
      return next;
    });
  }, []);

  const clear = () => {
    setTimes([]);
    saveTimes([]);
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[1fr_280px]">
      <section className="flex flex-col items-center gap-4">
        <p className="min-h-6 text-center font-mono text-sm text-neutral-500" data-testid="scramble">{scramble}</p>
        <SolveSurface ref={surface} settings={settings} freePlay onPhase={setPhase} onFinish={onFinish} />
        <p className="text-sm text-neutral-500" data-testid="phase" data-phase={phase}>
          {phase === "idle" && "Press Space to scramble. Turning the cube now is untimed practice."}
          {phase === "inspecting" && "Inspecting. The timer starts on your first turn."}
          {phase === "solving" && "Solving…"}
          {phase === "done" &&
            (last?.time != null
              ? `${formatTime(last.time)} · ${last.qtm} QTM · ${last.tps.toFixed(2)} TPS. Space for the next one.`
              : "DNF. Space for the next one.")}
        </p>
        <p className="text-xs text-neutral-500">
          Esc resets · <kbd>`</kbd> perf overlay · <Link className="underline" href="/settings">Settings</Link>
        </p>
      </section>
      <SessionStats times={times} onClear={clear} />
    </div>
  );
}
