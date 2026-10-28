// A locked Premium feature (new_docs/SPEC_2.md § 2.4): what it is and a link to /premium. Shows
// only counts the server already allows (analysis_teaser); never analysis values.
import Link from "next/link";
import { Lock } from "./icons";
import { card } from "./ui";

export function PremiumLocked({ title, body, testId }: { title: string; body: string; testId?: string }) {
  return (
    <section className={`${card} flex w-full flex-col gap-2 border-dashed p-5`} data-testid={testId}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Lock size={16} className="text-muted" />
        {title}
      </h2>
      <p className="text-sm text-muted">{body}</p>
      <Link className="link self-start text-sm font-medium" href="/premium">Unlock with Premium</Link>
    </section>
  );
}
