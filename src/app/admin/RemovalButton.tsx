"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn } from "@/components/ui";

/** Take a Daily Comp result off the leaderboard, or put it back. */
export function RemovalButton({ eventId, userId, remove }: { eventId: string; userId: string; remove: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const act = async () => {
    setBusy(true);
    const res = await fetch("/api/admin/daily/removal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_id: eventId, user_id: userId, remove }),
    });
    setBusy(false);
    if (res.ok) router.refresh();
  };
  return (
    <button onClick={act} disabled={busy} className={btn(remove ? "ghost" : "secondary", "sm")} data-testid={remove ? "daily-remove" : "daily-restore"}>
      {remove ? "Remove" : "Restore"}
    </button>
  );
}
