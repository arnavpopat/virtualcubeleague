// What each anti-cheat / bookkeeping flag on a solve means (src/engine/verify.ts,
// solve_submit, housekeeping, /api/room/forfeit, daily_start, /api/solve/submit).
export const FLAG_INFO: Record<string, { label: string; suspicious: boolean }> = {
  LOW_MOVE_COUNT: { label: "Under 40 quarter turns: solver-length solution", suspicious: true },
  HIGH_TPS: { label: "Over 15 turns per second, sustained for 2 seconds", suspicious: true },
  UNIFORM_TIMING: { label: "Machine-even gaps between moves (macro?)", suspicious: true },
  CLOCK_MISMATCH: { label: "Solve took longer than the time since the scramble was shown", suspicious: true },
  INSPECTION: { label: "Over 15s inspection, measured by the server", suspicious: true },
  DAILY_OUTLIER: { label: "Daily Comp average over 15% better than the player's previous best", suspicious: true },
  LATE: { label: "Submitted after the 10-minute deadline", suspicious: false },
  TIMEOUT: { label: "Never submitted: DNF at the deadline", suspicious: false },
  FORFEIT: { label: "Disconnected from a live round", suspicious: false },
  ABANDONED: { label: "Daily attempt left unfinished, then the next one started", suspicious: false },
};

export const SUSPICIOUS_FLAGS = Object.entries(FLAG_INFO).filter(([, f]) => f.suspicious).map(([k]) => k);
