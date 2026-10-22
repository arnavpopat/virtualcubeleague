// Daily Scramble / Daily Comp results (new_docs/SPEC_2.md § 9-10): WCA Ao5, how results are
// written, share text, and the outlier rule. Pure, so the server, the pages and tests share it.
import { formatTime } from "@/lib/format";

export type DailyKind = "scramble" | "comp";
/** One attempt: a time in ms, or null for DNF. */
export type Attempt = number | null;

/** WCA Ao5: drop best and worst, mean of the middle 3; 2+ DNFs is a DNF average. Same as wca_ao5() in SQL. */
export function wcaAo5(times: readonly Attempt[]): number | "DNF" | null {
  if (times.length !== 5) return null;
  if (times.filter((t) => t === null).length >= 2) return "DNF";
  const sorted = times.map((t) => (t === null ? Infinity : t)).sort((a, b) => a - b);
  return Math.round((sorted[1] + sorted[2] + sorted[3]) / 3);
}

export const showAttempt = (t: Attempt) => (t === null ? "DNF" : formatTime(t));

/** The 5 attempts WCA-style, best and worst in parentheses: "10.21 (13.02) 11.40 (9.87) 12.11". */
export function wcaList(times: readonly Attempt[]): { text: string; dropped: boolean }[] {
  if (times.length !== 5) return times.map((t) => ({ text: showAttempt(t), dropped: false }));
  const key = (t: Attempt) => (t === null ? Infinity : t);
  let best = 0;
  let worst = 0;
  times.forEach((t, i) => {
    if (key(t) < key(times[best])) best = i;
    if (key(t) >= key(times[worst])) worst = i;
  });
  if (worst === best) worst = best === 0 ? 1 : 0; // all equal: still drop two
  return times.map((t, i) => ({ text: i === best || i === worst ? `(${showAttempt(t)})` : showAttempt(t), dropped: i === best || i === worst }));
}

/** "Top 18%": rounded up, so a share never claims better than the real placing. */
export function topPercent(rank: number, total: number): number {
  return Math.max(1, Math.ceil((rank / Math.max(total, 1)) * 100));
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

/** 🟩 faster than your ao12, 🟨 within 10% of it, 🟧 slower, 🟥 DNF, ⬜ no history yet. */
export function square(t: Attempt, ao12: number | null): string {
  if (t === null) return "🟥";
  if (ao12 === null) return "⬜";
  if (t < ao12) return "🟩";
  return t <= ao12 * 1.1 ? "🟨" : "🟧";
}

const SITE = "virtualcubeleague.com/daily";

export function scrambleShareText(r: { number: number; timeMs: Attempt; qtm: number; tps: number | null; rank: number | null; total: number }): string {
  const line = r.timeMs === null ? "⏱ DNF" : `⏱ ${formatTime(r.timeMs)} · ${r.qtm} moves · ${(r.tps ?? 0).toFixed(1)} TPS`;
  const place = r.rank ? `🏆 Top ${topPercent(r.rank, r.total)}% (${ordinal(r.rank)} of ${r.total})` : null;
  return [`VCL Daily Scramble #${r.number}`, line, place, SITE].filter(Boolean).join("\n");
}

export function compShareText(r: { number: number; times: readonly Attempt[]; ao12: number | null; rank: number | null; total: number }): string {
  const avg = wcaAo5(r.times);
  const list = wcaList(r.times);
  const squares = r.times.map((t, i) => `${square(t, r.ao12)} ${list[i].text}`).join("  ");
  const place = r.rank ? `#${r.rank} of ${r.total} · Top ${topPercent(r.rank, r.total)}%` : null;
  return [`VCL Daily Comp #${r.number} · Ao5 ${avg === null ? "–" : avg === "DNF" ? "DNF" : formatTime(avg)}`, squares, place, SITE]
    .filter(Boolean).join("\n");
}

/** DAILY_OUTLIER: a Daily Comp average more than 15% better than the player's previous best one. */
export function isOutlier(ao5: number | "DNF" | null, previousBest: number | null): boolean {
  return typeof ao5 === "number" && previousBest !== null && ao5 < previousBest * 0.85;
}

/** UTC day start of the next Daily, from a time in ms. */
export function nextDailyAt(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
