"use client";

// Rolling averages over solve number (up to 3 series: --series-1..3, validated as a set): 2px
// lines with gaps at DNF / not-yet-defined points, end dots with a surface ring and direct
// labels, a legend, recessive grid, crosshair + tooltip on hover, arrow keys on focus, and a
// table view. Long histories are thinned to at most MAX_POINTS for drawing; the readout and
// the table use the real values. Drawn at its real width (one viewBox unit = one CSS pixel), so
// text stays readable on a phone.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Avg } from "@/lib/stats/averages";
import { formatTime } from "@/lib/format";
import { ticks } from "@/lib/stats/ticks";

export interface TrendSeries {
  label: string;
  /** One value per solve; null / "DNF" leave a gap. */
  values: Avg[];
}

const H = 240;
const PAD = { top: 16, right: 64, bottom: 26, left: 52 };
const MAX_POINTS = 600;
const COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];
const num = (v: Avg): number | null => (typeof v === "number" ? v : null);

/** `unit` names the x-axis steps ("solve", "attempt"). */
export function TrendChart({ series, title, unit = "solve" }: { series: TrendSeries[]; title: string; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  const titleId = useId();
  const n = series[0]?.values.length ?? 0;

  const geo = useMemo(() => {
    const all = series.flatMap((s) => s.values.map(num).filter((v): v is number => v !== null));
    if (!all.length) return null;
    const t = ticks(Math.min(...all), Math.max(...all));
    const lo = t[0];
    const hi = t[t.length - 1];
    const x = (i: number) => PAD.left + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.left - PAD.right));
    const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom);
    const step = Math.max(1, Math.ceil(n / MAX_POINTS));
    const paths = series.map((s) => {
      let d = "";
      let pen = false;
      for (let i = 0; i < n; i += i + step >= n && i !== n - 1 ? n - 1 - i : step) {
        const v = num(s.values[i]);
        if (v === null) { pen = false; continue; }
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      return d;
    });
    const ends = series.map((s) => {
      for (let i = n - 1; i >= 0; i--) if (num(s.values[i]) !== null) return { i, v: num(s.values[i])! };
      return null;
    });
    // Direct labels: keep at least 13px apart so ends at similar values don't collide.
    const labelY: (number | null)[] = ends.map((e) => (e ? y(e.v) : null));
    const order = labelY.map((v, k) => ({ v, k })).filter((o): o is { v: number; k: number } => o.v !== null).sort((a, b) => a.v - b.v);
    for (let j = 1; j < order.length; j++) {
      if (order[j].v - order[j - 1].v < 13) order[j].v = order[j - 1].v + 13;
      labelY[order[j].k] = order[j].v;
    }
    return { t, x, y, paths, ends, labelY };
  }, [series, n, W]);

  const drawn = geo !== null;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawn]);

  if (!geo) return <p className="text-sm text-muted">Averages appear after your first five {unit}s.</p>;
  const last = n - 1;
  const toIndex = (clientX: number) => {
    const box = svgRef.current!.getBoundingClientRect();
    const f = (((clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right);
    return Math.max(0, Math.min(last, Math.round(f * last)));
  };
  const h = hover;
  const tableStep = Math.max(1, Math.ceil(n / 100));
  const rows = Array.from({ length: Math.ceil(n / tableStep) }, (_, k) => Math.min(last, k * tableStep)).reverse();
  if (rows[0] !== last) rows.unshift(last);

  return (
    <figure className="flex flex-col gap-2" data-testid="trend-chart">
      <figcaption id={titleId} className="sr-only">{title}</figcaption>
      <ul className="flex flex-wrap gap-4 text-xs text-muted" aria-label="Legend">
        {series.map((s, k) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: COLORS[k] }} />
            {s.label}
          </li>
        ))}
      </ul>
      <div ref={box} className="relative">
        <svg
          ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} tabIndex={0}
          className="w-full touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--series-1)]"
          onPointerMove={(e) => setHover(toIndex(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover(last)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? last) - 1));
            else if (e.key === "ArrowRight") setHover((v) => Math.min(last, (v ?? last) + 1));
            else return;
            e.preventDefault();
          }}
        >
          {geo.t.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--chart-grid)" strokeWidth={1} />
              <text x={PAD.left - 8} y={geo.y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-secondary)" className="tabular-nums">
                {formatTime(v)}
              </text>
            </g>
          ))}
          {geo.paths.map((d, k) => (
            <path key={k} d={d} fill="none" stroke={COLORS[k]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {h !== null && <line x1={geo.x(h)} x2={geo.x(h)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--text-secondary)" strokeWidth={1} />}
          {geo.ends.map((e, k) => e && (
            <g key={k}>
              <circle cx={geo.x(e.i)} cy={geo.y(e.v)} r={4.5} fill={COLORS[k]} stroke="var(--background)" strokeWidth={2} />
              <text x={geo.x(e.i) + 9} y={geo.labelY[k]!} dy="0.32em" fontSize={11} fontWeight={600} fill="currentColor" className="tabular-nums">
                {series[k].label}
              </text>
            </g>
          ))}
          {h !== null && series.map((s, k) => {
            const v = num(s.values[h]);
            return v === null ? null : <circle key={k} cx={geo.x(h)} cy={geo.y(v)} r={4.5} fill={COLORS[k]} stroke="var(--background)" strokeWidth={2} />;
          })}
          <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--text-secondary)">{unit} 1</text>
          <text x={W - PAD.right} y={H - 6} fontSize={11} fill="var(--text-secondary)" textAnchor="end">{unit} {n}</text>
        </svg>
        {h !== null && (
          <div
            className="pointer-events-none absolute top-0 rounded border border-line bg-surface px-3 py-2 text-xs shadow"
            style={{ left: `${(geo.x(h) / W) * 100}%`, transform: h > last / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}
            data-testid="trend-tooltip"
          >
            <div className="mb-1 text-muted">{unit} {h + 1}</div>
            {series.map((s, k) => (
              <div key={s.label} className="flex items-center gap-2">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[k] }} />
                <span className="text-muted">{s.label}</span>
                <span className="ml-auto font-mono font-semibold tabular-nums">
                  {s.values[h] === "DNF" ? "DNF" : num(s.values[h]) === null ? "–" : formatTime(num(s.values[h])!)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Show as table{tableStep > 1 ? ` (one row per ${tableStep} ${unit}s)` : ""}</summary>
        <table className="mt-2 w-full max-w-md tabular-nums">
          <thead>
            <tr className="text-left text-muted">
              <th className="font-normal capitalize">{unit}</th>
              {series.map((s) => <th key={s.label} className="text-right font-normal">{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i} className="border-t border-line">
                <td>{i + 1}</td>
                {series.map((s) => (
                  <td key={s.label} className="text-right font-mono">
                    {s.values[i] === "DNF" ? "DNF" : num(s.values[i]) === null ? "–" : formatTime(num(s.values[i])!)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
