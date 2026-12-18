"use client";

// Time until the next Daily (00:00 California time), shown in the player's own time zone.
import { useEffect, useState } from "react";
import { nextDailyAt } from "@/lib/daily/day";
import { useHydrated } from "@/lib/useHydrated";

export function Countdown() {
  const hydrated = useHydrated();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  if (!hydrated) return <span className="text-sm text-muted">&nbsp;</span>;
  const next = nextDailyAt(now);
  const mins = Math.max(0, Math.ceil((next - now) / 60_000));
  const at = new Date(next).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <span className="text-sm text-muted" data-testid="countdown">
      Next Daily in {Math.floor(mins / 60)}h {mins % 60}m (at {at} your time)
    </span>
  );
}
