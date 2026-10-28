"use client";

// TPS over the solve (rolling 1s window) for the Move log view: one 2px line, stage boundaries
// as dashed rules labeled at the top, a recessive grid, crosshair + tooltip on hover, arrow
// keys on focus, and click to seek the replay to that moment. Drawn at its real width (one
// viewBox unit = one CSS pixel), so text stays readable on a phone.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { TpsPoint } from "@/lib/analysis/moveLog";
import { ticks } from "@/lib/stats/ticks";

const H = 180;
const PAD = { top: 22, right: 16, bottom: 24, left: 36 };

export function TpsChart({ points, boundaries, onSeek }: {
  points: TpsPoint[];
  boundaries: { t: number; label: string }[];
  onSeek: (t: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  const titleId = useId();
  const last = points.length - 1;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const end = points[last]?.t || 1;
    const t = ticks(0, Math.max(4, ...points.map((p) => p.tps)));
    const hi = t[t.length - 1];
    const x = (ms: number) => PAD.left + (ms / end) * (W - PAD.left - PAD.right);
    const y = (v: number) => PAD.top + (1 - v / hi) * (H - PAD.top - PAD.bottom);
    const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.tps).toFixed(1)}`).join("");
    return { t, x, y, d, end };
  }, [points, last, W]);

  if (last < 1) return null;
  const toIndex = (clientX: number) => {
    const box = svgRef.current!.getBoundingClientRect();
    const ms = ((((clientX - box.left) / box.width) * W - PAD.left) / (W - PAD.left - PAD.right)) * geo.end;
    return Math.max(0, Math.min(last, Math.round((ms / geo.end) * last)));
  };
  const h = hover === null ? null : points[hover];
  // Stage labels sit left of their rule; drop one that would run into the previous label.
  let lastLabel = -Infinity;
  const labeled = boundaries.map((b) => {
    const x = geo.x(b.t);
    const ok = x - b.label.length * 6 - 4 >= lastLabel;
    if (ok) lastLabel = x;
    return ok;
  });

  return (
    <figure className="flex flex-col gap-1" data-testid="tps-chart">
      <figcaption id={titleId} className="text-sm text-muted">TPS over the solve (last second, QTM). Click to jump the replay there.</figcaption>
      <div ref={box} className="relative">
        <svg
          ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} tabIndex={0}
          className="w-full cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--series-1)]"
          onPointerMove={(e) => setHover(toIndex(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => onSeek(points[toIndex(e.clientX)].t)}
          onFocus={() => setHover(last)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            const step = Math.max(1, Math.round(last / 50));
            if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? last) - step));
            else if (e.key === "ArrowRight") setHover((v) => Math.min(last, (v ?? last) + step));
            else if (e.key === "Enter" && hover !== null) onSeek(points[hover].t);
            else return;
            e.preventDefault();
          }}
        >
          {geo.t.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={geo.y(v)} y2={geo.y(v)} stroke="var(--chart-grid)" strokeWidth={1} />
              <text x={PAD.left - 6} y={geo.y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--text-secondary)" className="tabular-nums">{v}</text>
            </g>
          ))}
          {boundaries.map((b, k) => (
            <g key={k}>
              <line x1={geo.x(b.t)} x2={geo.x(b.t)} y1={PAD.top - 4} y2={H - PAD.bottom} stroke="var(--text-secondary)" strokeWidth={1} strokeDasharray="3 3" opacity={0.6} />
              {labeled[k] && <text x={geo.x(b.t) - 2} y={PAD.top - 8} fontSize={10} textAnchor="end" fill="var(--text-secondary)">{b.label}</text>}
            </g>
          ))}
          <path d={geo.d} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {h && (
            <>
              <line x1={geo.x(h.t)} x2={geo.x(h.t)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--text-secondary)" strokeWidth={1} />
              <circle cx={geo.x(h.t)} cy={geo.y(h.tps)} r={4.5} fill="var(--series-1)" stroke="var(--background)" strokeWidth={2} />
            </>
          )}
          <text x={PAD.left} y={H - 6} fontSize={11} fill="var(--text-secondary)">0s</text>
          <text x={W - PAD.right} y={H - 6} fontSize={11} fill="var(--text-secondary)" textAnchor="end">{(geo.end / 1000).toFixed(2)}s</text>
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute top-0 rounded border border-line bg-surface px-3 py-2 text-xs shadow"
            style={{ left: `${(geo.x(h.t) / W) * 100}%`, transform: hover! > last / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}
          >
            <div className="text-muted">{(h.t / 1000).toFixed(2)}s</div>
            <div className="font-mono font-semibold tabular-nums">{h.tps.toFixed(1)} TPS</div>
          </div>
        )}
      </div>
    </figure>
  );
}
