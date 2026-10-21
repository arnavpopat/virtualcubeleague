// Rating tiers shown on the Ranked page (200-point bands; new players start at 1500,
// mid-Skilled). Names, floors and colors live here only.

export interface Tier {
  name: string;
  floor: number;
  /** Text / bar color on light and dark surfaces (chosen for contrast on each). */
  light: string;
  dark: string;
}

export const TIERS: Tier[] = [
  { name: "Beginner", floor: -Infinity, light: "#6b6860", dark: "#a7a399" },
  { name: "Novice", floor: 1000, light: "#2e7d4a", dark: "#6cc287" },
  { name: "Intermediate", floor: 1200, light: "#2563b8", dark: "#6aa8ec" },
  { name: "Skilled", floor: 1400, light: "#6a4fc4", dark: "#a693ee" },
  { name: "Advanced", floor: 1600, light: "#1d7a6f", dark: "#4fb8a9" },
  { name: "Expert", floor: 1800, light: "#b5532f", dark: "#e08a69" },
  { name: "Master", floor: 2000, light: "#8f6400", dark: "#e7b84a" },
  { name: "Grandmaster", floor: 2200, light: "#b8322a", dark: "#f07a70" },
];

export interface TierProgress {
  tier: Tier;
  next: Tier | null;
  /** 0..1 through the current band (1 at the top tier). */
  progress: number;
  /** Rating points to the next tier (rounded up), or 0 at the top. */
  toNext: number;
}

export function tierFor(rating: number): TierProgress {
  let i = 0;
  while (i + 1 < TIERS.length && rating >= TIERS[i + 1].floor) i++;
  const tier = TIERS[i];
  const next = TIERS[i + 1] ?? null;
  if (!next) return { tier, next: null, progress: 1, toNext: 0 };
  const floor = Number.isFinite(tier.floor) ? tier.floor : next.floor - 200; // Beginner: show the last 200 below Novice
  const progress = Math.min(1, Math.max(0, (rating - floor) / (next.floor - floor)));
  return { tier, next, progress, toNext: Math.max(1, Math.ceil(next.floor - rating)) };
}

/** Current and best run of consecutive wins, from outcomes oldest → newest. Draws and losses end a run. */
export function winStreaks(outcomes: readonly (string | null)[]): { current: number; best: number } {
  let run = 0;
  let best = 0;
  for (const o of outcomes) {
    run = o === "win" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}
