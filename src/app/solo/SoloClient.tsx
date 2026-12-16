"use client";

import Link from "next/link";
import { ChallengeButton } from "@/components/ChallengeButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { CubeStage } from "@/components/CubeStage";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { SessionStats } from "@/components/SessionStats";
import { verify } from "@/engine";
import { formatTime } from "@/lib/format";
import { randomMoveScramble } from "@/lib/solo/scramble";
import type { SoloSolve } from "@/lib/solo/stats";
import type { SolvePhase, SolveResult } from "@/lib/solve/session";
import { useSettings } from "@/lib/useSettings";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";

const TIMES_KEY = "vcl.solo.session";

interface ServerScramble {
  scramble: string;
  token: string;
}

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

async function fetchScramble(): Promise<ServerScramble | null> {
  try {
    const res = await fetch("/api/solo/scramble", { cache: "no-store" });
    return res.ok ? ((await res.json()) as ServerScramble) : null;
  } catch {
    return null;
  }
}

export function SoloClient() {
  const surface = useRef<SolveSurfaceHandle>(null);
  const { settings } = useSettings();
  const user = useUser();
  const [phase, setPhase] = useState<SolvePhase>("idle");
  const [scramble, setScramble] = useState("");
  const [times, setTimes] = useState<SoloSolve[]>([]);
  const [last, setLast] = useState<SoloSolve | null>(null);
  const [saveStatus, setSaveStatus] = useState<"saving" | "saved" | "failed" | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null); // the last saved solve, for "Challenge a friend"

  // Signed in: random-state scrambles from the server, prefetched one ahead.
  const prefetched = useRef<Promise<ServerScramble | null> | null>(null);
  const tokens = useRef(new Map<string, string>());
  const starting = useRef(false);

  useEffect(() => {
    setTimes(loadTimes());
  }, []);

  useEffect(() => {
    prefetched.current = user ? fetchScramble() : null;
  }, [user]);

  const newSolve = useCallback(async () => {
    if (starting.current) return;
    starting.current = true;
    let s = randomMoveScramble();
    // Still checking the session (Space pressed right after the page loaded): read it from the
    // cookie, which is instant, rather than fall back to an unsaved local scramble.
    const signedIn = user === undefined ? Boolean((await createClient().auth.getSession()).data.session) : Boolean(user);
    if (signedIn) {
      const got = (await prefetched.current) ?? (await fetchScramble());
      prefetched.current = fetchScramble();
      if (got) {
        s = got.scramble;
        tokens.current.set(got.scramble, got.token);
      }
    }
    setScramble(s);
    setLast(null);
    setSaveStatus(null);
    setSavedId(null);
    surface.current?.start(s);
    starting.current = false;
  }, [user]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat && (phase === "idle" || phase === "done")) void newSolve();
      } else if (e.code === "Escape") {
        surface.current?.reset();
        setScramble("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, newSolve]);

  const onFinish = useCallback(async (r: SolveResult) => {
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

    const token = tokens.current.get(r.scramble);
    if (!v?.ok || !token) return; // anonymous, random-move or DNF: stays local
    tokens.current.delete(r.scramble);
    setSavedId(null);
    setSaveStatus("saving");
    const res = await fetch("/api/solo/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scramble: r.scramble, token, moves: r.log, inspection_ms: r.inspection_ms }),
    }).catch(() => null);
    setSaveStatus(res?.ok ? "saved" : "failed");
    if (res?.ok) setSavedId(((await res.json().catch(() => null)) as { solve?: { id?: string } } | null)?.solve?.id ?? null);
  }, []);

  const clear = () => {
    setTimes([]);
    saveTimes([]);
  };

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[1fr_280px]">
      <CubeStage
        top="Solo practice"
        scramble={<p className="text-center font-mono text-sm text-muted" data-testid="scramble">{scramble}</p>}
        below={
          <>
            <p className="text-sm text-muted" data-testid="phase" data-phase={phase}>
              {phase === "idle" && "Press Space to scramble. Turning the cube now is untimed practice."}
              {phase === "inspecting" && "Inspecting. The timer starts on your first turn."}
              {phase === "solving" && "Solving…"}
              {phase === "done" &&
                (last?.time != null
                  ? `${formatTime(last.time)} · ${last.qtm} QTM · ${last.tps.toFixed(2)} TPS. Space for the next one.`
                  : "DNF. Space for the next one.")}
            </p>
            <p className="min-h-4 text-xs text-muted" data-testid="save-status" data-status={saveStatus ?? ""}>
              {saveStatus === "saving" && "Saving…"}
              {saveStatus === "saved" && "Saved to your history."}
              {saveStatus === "failed" && "Couldn't save this solve."}
              {user === null && (
                <>
                  Solves stay in this browser. <Link className="link" href="/login?next=/solo">Sign in</Link> to keep them.
                </>
              )}
            </p>
            {phase === "done" && savedId && (
              <span className="flex flex-wrap items-center justify-center gap-3">
                <ChallengeButton key={savedId} solveId={savedId} label="Challenge a friend with this scramble" />
                <Link className="link text-sm" href={`/stats/solve/${savedId}`} data-testid="solve-details">Splits &amp; move log</Link>
              </span>
            )}
            <p className="text-xs text-muted" data-testid="solo-hints">
              Esc resets · <kbd>?</kbd>{" "}
              <button
                type="button" className="link" data-testid="show-keys"
                // Blur, or the next Space (start a solve) would click it again.
                onClick={(e) => { e.currentTarget.blur(); surface.current?.showKeys(); }}
              >
                keys
              </button>{" "}
              · <kbd>`</kbd> perf overlay · <Link className="link" href="/settings">Settings</Link>
            </p>
          </>
        }
      >
        <SolveSurface ref={surface} settings={settings} freePlay onPhase={setPhase} onFinish={onFinish} />
      </CubeStage>
      <SessionStats times={times} onClear={clear} />
    </div>
  );
}
