import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { card } from "@/components/ui";
import { NotifyWeekly } from "./NotifyWeekly";

export const metadata: Metadata = {
  title: "Weekly Comp · VirtualCubeLeague",
  description: "A weekly cubing competition with a live final. Coming soon.",
};

const PLAN: { title: string; body: string }[] = [
  {
    title: "Monday to Saturday: qualify",
    body: "Five shared scrambles, an average of 5, played any time in the week. Divisions by rating, so you race people near your level.",
  },
  {
    title: "Sunday: the Live Final",
    body: "The top 8 race head-to-head in live rooms: best of 3 in the quarterfinals and semifinals, best of 5 in the final. Spectators can watch.",
  },
  {
    title: "Free to enter",
    body: "No entry fee, ever. Any prizes come from sponsors.",
  },
];

// The Weekly Comp isn't built yet (new_docs/SPEC_2.md § 13): it starts once enough players do
// the Daily Comp. This page says what's planned and lets players ask to be told when it opens.
export default async function WeeklyPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: p } = user && !user.is_anonymous
    ? await supabase.from("profiles").select("settings").eq("id", user.id).maybeSingle()
    : { data: null };
  const settings = (p?.settings ?? {}) as { notify_weekly?: unknown };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12" data-testid="weekly">
      <header className="flex flex-col gap-3">
        <span className="self-start rounded-full border border-accent/50 px-3 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent">
          Coming soon
        </span>
        <h1 className="text-4xl font-semibold">Weekly Comp + Live Final</h1>
        <p className="text-lg text-muted">
          A week-long qualifier that ends in a live, head-to-head final. It opens once enough players are doing the{" "}
          <Link className="link" href="/daily/comp">Daily Comp</Link> every day.
        </p>
      </header>
      <ol className="grid gap-4 sm:grid-cols-3">
        {PLAN.map((s) => (
          <li key={s.title} className={`${card} flex flex-col gap-2 p-5`}>
            <h2 className="font-semibold">{s.title}</h2>
            <p className="text-sm text-muted">{s.body}</p>
          </li>
        ))}
      </ol>
      <NotifyWeekly userId={p ? user!.id : null} initial={settings.notify_weekly === true} />
    </div>
  );
}
