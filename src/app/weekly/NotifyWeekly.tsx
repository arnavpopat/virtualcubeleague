"use client";

// "Notify me" for the Weekly Comp: stored as profiles.settings.notify_weekly (accounts only;
// we'd email you, so guests and logged-out visitors are asked to sign in).
import Link from "next/link";
import { useState } from "react";
import { patchProfileSettings } from "@/lib/profileSettings";
import { btn, card } from "@/components/ui";

export function NotifyWeekly({ userId, initial }: { userId: string | null; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  if (!userId) {
    return (
      <section className={`${card} flex flex-col items-start gap-3 p-6`} data-testid="notify-weekly-signin">
        <p>Want to know when it opens? Sign in and turn on Notify me.</p>
        <Link href="/login?next=/weekly" className={btn("primary", "md")}>Sign in</Link>
      </section>
    );
  }
  const toggle = async () => {
    setBusy(true);
    await patchProfileSettings(userId, { notify_weekly: !on });
    setOn(!on);
    setBusy(false);
  };
  return (
    <section className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
      <div className="flex flex-col gap-1">
        <p className="font-semibold">Notify me when it opens</p>
        <p className="text-sm text-muted">One email when the Weekly Comp launches. Turn it off any time here.</p>
      </div>
      <button
        role="switch" aria-checked={on} onClick={toggle} disabled={busy} data-testid="notify-weekly"
        className={btn(on ? "accent" : "secondary", "md", "min-w-36")}
      >
        {on ? "You'll be notified" : "Notify me"}
      </button>
    </section>
  );
}
