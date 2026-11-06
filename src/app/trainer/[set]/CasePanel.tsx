"use client";

// The open case on a trainer set page: its algorithms, your own algorithm (checked by the
// server), and with Premium your history on it (CaseHistory).
import Link from "next/link";
import { useState } from "react";
import { btn, card, input } from "@/components/ui";
import { type CaseSetId, SETS } from "@/lib/trainer/sets";
import type { CaseStats } from "@/lib/trainer/useTrainerData";
import { CaseHistory } from "./CaseHistory";

export function CasePanel({ set, id, stats, userId, premium, onSave, onClose }: {
  set: CaseSetId; id: string; stats: CaseStats; userId: string | null; premium: boolean;
  onSave: (id: string, alg: string) => Promise<string | null>; onClose: () => void;
}) {
  const canSave = Boolean(userId);
  const c = SETS[set].cases.find((x) => x.id === id)!;
  const [draft, setDraft] = useState(stats.alg ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => setMsg((await onSave(id, draft)) ?? (draft.trim() ? "Saved: it solves the case." : "Cleared."));
  return (
    <section className={`${card} sticky bottom-4 flex max-h-[60vh] flex-col gap-3 overflow-y-auto p-5 shadow-lg`} data-testid="case-panel">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{c.name} <span className="text-sm font-normal text-muted">· {c.group}</span></h2>
        <button className={btn("ghost", "sm")} onClick={onClose}>Close</button>
      </div>
      <ul className="flex flex-col gap-1 font-mono text-sm">
        {c.algs.map((a) => <li key={a}>{a}</li>)}
      </ul>
      {canSave && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Your own algorithm (checked before saving)"
            className={`${input} min-w-0 flex-1 font-mono`} aria-label="Your algorithm" data-testid="own-alg"
          />
          <button className={btn("secondary", "md")} onClick={save} data-testid="own-alg-save">Save</button>
        </div>
      )}
      {msg && <p className="text-sm" data-testid="own-alg-msg">{msg}</p>}
      {premium && userId ? (
        <CaseHistory set={set} id={id} userId={userId} />
      ) : userId && (
        <p className="text-sm text-muted" data-testid="case-history-locked">
          Your history on this case{set !== "f2l" && " and how it goes in your real solves"}: <Link className="link" href="/premium">Premium</Link>
        </p>
      )}
    </section>
  );
}
