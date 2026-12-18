// The Daily's day: midnight to midnight California time, matching daily_zone() in
// supabase/schema.sql. Works in the browser and on the server (no server-only imports).
export const DAILY_TIME_ZONE = "America/Los_Angeles";

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: DAILY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: DAILY_TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
});

/** The Daily day (YYYY-MM-DD) at a time in ms; today by default. */
export function dailyDay(at: number = Date.now()): string {
  return dayFormat.format(at);
}

/** California's offset from UTC at a time, in ms (−8h in winter, −7h in summer). */
function offsetAt(t: number): number {
  const p = Object.fromEntries(partsFormat.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wall - Math.floor(t / 1000) * 1000;
}

/** Start of the next Daily (00:00 California time), from a time in ms. */
export function nextDailyAt(now: number): number {
  const [y, m, d] = dailyDay(now).split("-").map(Number);
  const midnight = Date.UTC(y, m - 1, d + 1); // tomorrow's midnight, as if it were UTC
  const first = midnight - offsetAt(midnight);
  return midnight - offsetAt(first); // the offset that actually applies then (DST changes)
}
