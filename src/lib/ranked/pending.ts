"use client";

// Unacknowledged solve submissions (ranked, daily; docs/API.md step 8): saved to localStorage
// before the first request, retried with backoff until the server answers.
// Note the server DNFs submits that arrive more than ~5s after the solve ends,
// so this rescues short network blips, not long outages.
import type { LogEntry } from "@/engine";

export type PendingSubmit =
  | { participant_id: string; moves: LogEntry[]; inspection_ms: number }
  | { participant_id: string; dnf: true };

export interface SubmitResponse {
  solve?: { dnf: boolean; time_ms: number | null; qtm: number; tps: number | null };
  match?: {
    status: string;
    opponent_finished: boolean;
    result?: "win" | "loss" | "draw";
    opponent_time_ms?: number | null;
    rating_before?: number;
    rating_after?: number;
    ghost?: { username: string; rating: number; time_ms: number; result: "win" | "loss" | "draw" };
  };
  /** Daily attempt: your place so far. */
  daily?: { kind: "scramble" | "comp"; number: number; rank: number | null; total: number; attempts: number };
  error?: string;
}

const KEY = "vcl.ranked.pending";

function readAll(): PendingSubmit[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeAll(list: PendingSubmit[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage blocked: the in-flight request still goes out
  }
}

export function findPending(participantId: string): PendingSubmit | undefined {
  return readAll().find((p) => p.participant_id === participantId);
}

function remove(participantId: string) {
  writeAll(readAll().filter((p) => p.participant_id !== participantId));
}

const DELAYS_MS = [0, 500, 1000, 2000, 4000, 8000];

/** Store, then POST with retries. Resolves with the server's answer (or a final error). */
export async function submitWithRetry(p: PendingSubmit): Promise<SubmitResponse & { status: number }> {
  writeAll([...readAll().filter((x) => x.participant_id !== p.participant_id), p]);
  let last: SubmitResponse & { status: number } = { status: 0, error: "network error" };
  for (const delay of DELAYS_MS) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const res = await fetch("/api/solve/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const body = (await res.json().catch(() => ({}))) as SubmitResponse;
      last = { ...body, status: res.status };
      // Done on success, "already submitted", or any client error (retrying won't help).
      if (res.status < 500) {
        remove(p.participant_id);
        return last;
      }
    } catch {
      // network error: retry
    }
  }
  return last;
}
