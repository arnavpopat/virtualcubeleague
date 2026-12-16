import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DAILY_TITLE, isDailyKind } from "@/lib/daily/data";
import { createClient } from "@/lib/supabase/server";
import { Countdown } from "../Countdown";
import { loadDailyPlay } from "../loadDailyPlay";
import { DailyPlay } from "./DailyPlay";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  const { kind } = await params;
  return { title: `${isDailyKind(kind) ? DAILY_TITLE[kind] : "Daily"} · VirtualCubeLeague` };
}

export default async function DailyKindPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isDailyKind(kind)) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const loaded = await loadDailyPlay(supabase, user, kind);

  const header = (
    <header className="flex flex-col items-center gap-1 text-center">
      <p className="text-sm text-muted"><Link className="hover:underline" href="/daily">Daily</Link></p>
      <h1 className="text-3xl font-semibold">{DAILY_TITLE[kind]}{loaded && ` #${loaded.event.number}`}</h1>
      <p className="text-sm text-muted">
        {kind === "comp" ? "Five scrambles, a WCA average, one try each. Account required." : "One scramble for everyone today, one attempt. No account needed."}
      </p>
      <Countdown />
    </header>
  );
  if (!loaded) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
        {header}
        <p className="text-center text-muted">Today&apos;s {DAILY_TITLE[kind]} isn&apos;t ready yet. Check back in a minute.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
      <DailyPlay header={header} title={DAILY_TITLE[kind]} {...loaded.data} />
    </div>
  );
}
