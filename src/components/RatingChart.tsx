"use client";

// Rating over ranked matches (one series): 2px line, end dot with a surface
// ring, current value labeled at the end, hairline grid, crosshair + tooltip on
// hover, arrow keys on focus, and a table view. Colors: --series-1 / --chart-grid.
import { useId, useMemo, useRef, useState } from "react";

export interface RatingPoint {
  rating: number;
  at: string; // ISO date of the match (or account creation for the starting point)
  outcome: string | null; // null for the starting point
}

const W = 640;
const H = 220;
const PAD = { top: 16, right: 56, bottom: 24, left: 44 };

/** Clean tick values covering [min, max]. */
function ticks(min: number, max: number): number[] {
  const span = Math.max(max - min, 1);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

interface Props {
  points: RatingPoint[];
  /** Accessible name; shown as the caption unless hideTitle (a parent heading already names it). */
  title?: string;
  hideTitle?: boolean;
  /** Shown instead of the chart when there are fewer than two points. */
  empty?: string;
}

export function RatingChart({ points, title = "Rating", hideTitle = false, empty = "The rating graph appears after your first ranked match." }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();

  const geo = useMemo(() => {
    const vals = points.map((p) => p.rating);
    const t = ticks(Math.min(...vals) - 10, Math.max(...vals) + 10);
    const lo = t[0];
    const hi = t[t.length - 1];
    const x = (i: number) => PAD.left + (points.length === 1 ? 0 : (i / (points.length - 1)) * (W - PAD.left - PAD.right));
    const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom);
    const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.rating).toFixed(1)}`).join("");
    return { t, x, y, path };
  }, [points]);

  if (points.length < 2) {
    return <p className="py-8 text-center text-sm text-muted" data-testid="rating-chart-empty">{empty}</p>;
  }

  const last = points.length - 1;
  const pointerToIndex = (clientX: number) => {
    const box = svgRef.current!.getBoundingClientRect();
    const vx = ((clientX - box.left) / box.width) * W;
    const f = (vx - PAD.left) / (W - PAD.left - PAD.right);
    return Math.max(0, Math.min(last, Math.round(f * last)));
  };
  const h = hover;

  return (
    <figure className="flex flex-col gap-2" data-testid="rating-chart">
      <figcaption id={titleId} className={hideTitle ? "sr-only" : "text-lg font-semibold"}>{title}</figcaption>
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--series-1)]"
          role="img"
          aria-labelledby={titleId}
          tabIndex={0}
          onPointerMove={(e) => setHover(pointerToIndex(e.clientX))}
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
                {Math.round(v)}
              </text>
            </g>
          ))}
          <path d={geo.path} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {h !== null && (
            <line x1={geo.x(h)} x2={geo.x(h)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--text-secondary)" strokeWidth={1} />
          )}
          {/* End dot (2px surface ring) and its value: the one direct label. */}
          <circle cx={geo.x(last)} cy={geo.y(points[last].rating)} r={5} fill="var(--series-1)" stroke="var(--background)" strokeWidth={2} />
          <text x={geo.x(last) + 10} y={geo.y(points[last].rating)} dy="0.32em" fontSize={12} fontWeight={600} fill="currentColor" className="tabular-nums">
            {Math.round(points[last].rating)}
          </text>
          {h !== null && h !== last && (
            <circle cx={geo.x(h)} cy={geo.y(points[h].rating)} r={5} fill="var(--series-1)" stroke="var(--background)" strokeWidth={2} />
          )}
          <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--text-secondary)">start</text>
          <text x={W - PAD.right} y={H - 6} fontSize={11} fill="var(--text-secondary)" textAnchor="end">match {last}</text>
        </svg>
        {h !== null && (
          <div
            className="pointer-events-none absolute top-0 rounded border border-line bg-surface px-3 py-2 text-xs shadow"
            style={{ left: `${(geo.x(h) / W) * 100}%`, transform: h > last / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}
            data-testid="rating-tooltip"
          >
            <div className="font-mono text-sm font-semibold tabular-nums">{Math.round(points[h].rating)}</div>
            <div className="text-muted">
              {h === 0 ? "start" : `match ${h} · ${points[h].outcome ?? ""}`} · {new Date(points[h].at).toLocaleDateString()}
            </div>
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Show as table</summary>
        <table className="mt-2 w-full max-w-sm tabular-nums">
          <thead>
            <tr className="text-left text-muted"><th className="font-normal">Match</th><th className="font-normal">Result</th><th className="text-right font-normal">Rating</th></tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i} className="border-t border-line">
                <td>{i === 0 ? "start" : i}</td>
                <td>{p.outcome ?? "–"}</td>
                <td className="text-right font-mono">{Math.round(p.rating)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
