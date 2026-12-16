// Smart mode (new_docs/SPEC_2.md § 3.4, premium): pick the next case weighted toward your weak
// ones. weight = 1 + z(avg time) + 2·fail rate + (learning ? 1 : 0), clamped to [0.25, 4]. The z
// score is against the other cases in the drill; untried cases get z = 0. Pure.

export interface SmartInput {
  /** Average of recent successful attempts, or null if none. */
  mean: number | null;
  /** Share of recent attempts that failed, 0..1. */
  failRate: number;
  learning: boolean;
}

export const MIN_WEIGHT = 0.25;
export const MAX_WEIGHT = 4;

export function smartWeights(ids: readonly string[], input: (id: string) => SmartInput): Map<string, number> {
  const means = ids.map((id) => input(id).mean).filter((m): m is number => m !== null);
  const mu = means.reduce((a, b) => a + b, 0) / (means.length || 1);
  const sd = Math.sqrt(means.reduce((a, b) => a + (b - mu) ** 2, 0) / (means.length || 1));
  return new Map(ids.map((id) => {
    const s = input(id);
    const z = s.mean === null || sd === 0 ? 0 : (s.mean - mu) / sd;
    const w = 1 + z + 2 * s.failRate + (s.learning ? 1 : 0);
    return [id, Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, w))];
  }));
}

/** A random id, chance proportional to its weight; never `avoid` (the case just drilled) unless it's the only one. */
export function weightedPick(ids: readonly string[], weights: Map<string, number>, random: () => number = Math.random, avoid?: string): string {
  const pool = ids.length > 1 && avoid !== undefined ? ids.filter((id) => id !== avoid) : ids;
  const total = pool.reduce((n, id) => n + (weights.get(id) ?? 1), 0);
  let r = random() * total;
  for (const id of pool) {
    r -= weights.get(id) ?? 1;
    if (r < 0) return id;
  }
  return pool[pool.length - 1];
}
