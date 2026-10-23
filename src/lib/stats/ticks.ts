// Y-axis gridlines for the trend chart: a round step (1, 2, 2.5, 5 × 10^k) giving about four
// intervals, from the step at or below the smallest value to the step at or above the largest,
// so every point is inside the axis.
export function ticks(min: number, max: number): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(Math.ceil(max / step) * step, lo + step);
  const out: number[] = [];
  for (let k = 0; lo + k * step <= hi + 1e-9; k++) out.push(lo + k * step);
  return out;
}
