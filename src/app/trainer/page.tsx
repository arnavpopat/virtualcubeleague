import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CASE_SETS, SETS, caseState } from "@/lib/trainer/sets";
import { DEFAULT_COLORS } from "@/renderer/constants";
import { CaseDiagram } from "@/components/CaseDiagram";
import { card } from "@/components/ui";

export const metadata: Metadata = { title: "Trainer · VirtualCubeLeague" };

// The trainer's front page (new_docs/SPEC_2.md § 3.6): the four sets, with how many cases you've
// marked learned. Trainer solves never touch rating or solo stats.
export default async function TrainerPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: prefs } = user
    ? await supabase.from("trainer_case_prefs").select("case_set").eq("status", "learned")
    : { data: [] };
  const learned = (set: string) => (prefs ?? []).filter((p) => p.case_set === set).length;
  const sample = { f2l: 3, oll: 26, pll: 15 } as const;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">Trainer</h1>
        <p className="max-w-2xl text-muted">
          Practice one part of the solve at a time: the cross, F2L pairs, OLL and PLL. Each case starts from a ready-made
          position and the timer starts on your first turn. Trainer solves never count toward your rating or stats.
        </p>
        {!user && <p className="text-sm text-muted"><Link className="link" href="/login?next=/trainer">Sign in</Link> to save your times and progress.</p>}
      </header>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/trainer/cross" className={`${card} flex flex-col gap-3 p-5 transition-colors hover:border-accent/50`} data-testid="trainer-set-cross">
          <h2 className="text-xl font-semibold">{SETS.cross.title}</h2>
          <p className="text-sm text-muted">{SETS.cross.blurb}</p>
        </Link>
        {CASE_SETS.map((set) => (
          <Link key={set} href={`/trainer/${set}`} className={`${card} flex flex-col gap-3 p-5 transition-colors hover:border-accent/50`} data-testid={`trainer-set-${set}`}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-xl font-semibold">{SETS[set].title}</h2>
              <CaseDiagram
                state={caseState(SETS[set].cases[sample[set]])} colors={DEFAULT_COLORS}
                view={set === "f2l" ? "iso" : "top"} orientationOnly={set === "oll"} pairOnly={set === "f2l"} size={56} label=""
              />
            </div>
            <p className="text-sm text-muted">{SETS[set].blurb}</p>
            {user && (
              <p className="text-sm" data-testid={`learned-${set}`}>
                {learned(set)} of {SETS[set].cases.length} learned
              </p>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
