// A tiny trend line of recent times (oldest → newest), for trainer case tiles.
// Neutral ink, so it reads on any tile tint; the numbers next to it carry the values.
export function Sparkline({ values, label, width = 64, height = 18 }: { values: number[]; label: string; width?: number; height?: number }) {
  if (values.length < 3) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i: number) => 1 + (i / (values.length - 1)) * (width - 2);
  // Slower is higher, as in the Stats trend chart.
  const y = (v: number) => 1.5 + (hi === lo ? 0.5 : 1 - (v - lo) / (hi - lo)) * (height - 3);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="text-muted" data-testid="sparkline">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
