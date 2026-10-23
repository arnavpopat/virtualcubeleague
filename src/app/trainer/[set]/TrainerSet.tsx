"use client";

// One case set (new_docs/SPEC_2.md § 3.5-3.6): every case with its diagram, your numbers and
// learning status, tinted by your average time (fast to slow); pick cases and drill them.
import Link from "next/link";
import { useMemo, useState } from "react";
import { CaseDiagram } from "@/components/CaseDiagram";
import { formatTime } from "@/lib/format";
import { type CaseSetId, SETS, caseState } from "@/lib/trainer/sets";
import { type CaseStats, EMPTY, type Status, useTrainerData } from "@/lib/trainer/useTrainerData";
import { useSettings } from "@/lib/useSettings";
import { btn, card, input, pill, select } from "@/components/ui";

const STATUS: { id: Status | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "not_started", label: "Not started" },
  { id: "learning", label: "Learning" },
  { id: "learned", label: "Learned" },
];
// Sequential tint (one hue, light to dark) for average time, quintiles of your own cases.
const TINT = [8, 16, 26, 38, 52];

export function TrainerSet({ set, userId }: { set: CaseSetId; userId: string | null }) {
  const { settings } = useSettings();
  const { stats, setStatus, setAlg } = useTrainerData(set, userId);
  const cases = SETS[set].cases;
  const [filter, setFilter] = useState<Status | "all">("all");
  const [group, setGroup] = useState("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);

  const of = (id: string): CaseStats => stats.get(id) ?? EMPTY;
  const groups = useMemo(() => [...new Set(cases.map((c) => c.group))], [cases]);
  const shown = cases.filter((c) => (filter === "all" || of(c.id).status === filter) && (group === "all" || c.group === group));
  // Quintile thresholds over cases you've timed.
  const means = cases.map((c) => of(c.id).ao12).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const tint = (v: number | null) => {
    if (v === null || means.length < 2) return 0;
    const q = means.findIndex((m) => m >= v) / means.length;
    return TINT[Math.min(4, Math.floor(q * 5))];
  };
  const drillIds = picked.size ? cases.filter((c) => picked.has(c.id)).map((c) => c.id) : shown.map((c) => c.id);
  const selectAll = () => setPicked((p) => new Set([...p, ...shown.map((c) => c.id)]));
  const drillHref = `/trainer/${set}/drill?cases=${drillIds.join(",")}`;
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="flex flex-col gap-5" data-testid="trainer-set">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted"><Link className="hover:underline" href="/trainer">Trainer</Link></p>
          <h1 className="text-3xl font-semibold">{SETS[set].title}</h1>
          <p className="max-w-xl text-sm text-muted">{SETS[set].blurb}</p>
        </div>
        <Link href={drillHref} className={btn("accent", "lg")} data-testid="drill-start">
          Drill {picked.size ? `${picked.size} selected` : `all ${shown.length} ${shown.length === 1 ? "case" : "cases"}`}
        </Link>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Learning status">
          {STATUS.map((s) => (
            <button key={s.id} onClick={() => setFilter(s.id)} aria-pressed={filter === s.id} className={pill(filter === s.id, "px-3 py-1 text-xs")}>
              {s.label}
            </button>
          ))}
        </div>
        <select value={group} onChange={(e) => setGroup(e.target.value)} className={select} aria-label="Group">
          <option value="all">All groups</option>
          {groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <span className="flex items-center gap-1.5">
          <button className={btn("secondary", "sm")} onClick={selectAll} data-testid="select-all">Select all{shown.length < cases.length ? ` (${shown.length} shown)` : ""}</button>
          {picked.size > 0 && (
            <>
              <button className={btn("ghost", "sm")} onClick={() => setPicked(new Set())} data-testid="select-clear">Clear</button>
              <span className="text-sm text-muted" data-testid="selected-count">{picked.size} selected</span>
            </>
          )}
        </span>
        {means.length > 1 && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted" aria-label="Tint shows your average time">
            faster {TINT.map((t) => <span key={t} className="inline-block h-3 w-4 rounded-sm" style={{ background: `color-mix(in oklab, var(--series-1) ${t}%, var(--surface))` }} />)} slower
          </span>
        )}
      </div>
      {!userId && <p className="text-sm text-muted"><Link className="link" href={`/login?next=/trainer/${set}`}>Sign in</Link> to save times, learning status and your own algorithms.</p>}

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6" data-testid="case-grid">
        {shown.map((c) => {
          const st = of(c.id);
          const isPicked = picked.has(c.id);
          return (
            <li
              key={c.id} data-case={c.id}
              className={`${card} relative flex flex-col items-center gap-1.5 p-3 ${isPicked ? "ring-2 ring-accent" : ""}`}
              style={{ background: `color-mix(in oklab, var(--series-1) ${tint(st.ao12)}%, var(--surface))` }}
            >
              <input
                type="checkbox" checked={isPicked} onChange={() => togglePick(c.id)} aria-label={`Select ${c.name}`} data-testid="pick"
                className="absolute left-2.5 top-2.5 h-4 w-4 cursor-pointer accent-[var(--accent)]"
              />
              <button onClick={() => togglePick(c.id)} aria-hidden tabIndex={-1} className="rounded-lg">
                <CaseDiagram state={caseState(c)} colors={settings.colors} view={set === "f2l" ? "iso" : "top"} orientationOnly={set === "oll"} pairOnly={set === "f2l"} size={84} label={c.name} />
              </button>
              <button className="text-sm font-medium hover:underline" onClick={() => setOpen(open === c.id ? null : c.id)}>{c.name}</button>
              <p className="font-mono text-[11px] text-muted tabular-nums">
                {st.attempts ? `${st.best !== null ? formatTime(st.best) : "–"} · ao12 ${st.ao12 !== null ? formatTime(Math.round(st.ao12)) : "–"} · ${st.attempts}×` : "not tried"}
              </p>
              {userId && (
                <select
                  value={st.status} onChange={(e) => setStatus(c.id, e.target.value as Status)} aria-label={`${c.name} status`}
                  className="rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px]"
                >
                  <option value="not_started">Not started</option>
                  <option value="learning">Learning</option>
                  <option value="learned">Learned</option>
                </select>
              )}
            </li>
          );
        })}
      </ul>

      {picked.size > 0 && !open && (
        <div className={`${card} sticky bottom-4 flex items-center justify-between gap-3 px-4 py-3 shadow-lg`} data-testid="pick-bar">
          <span className="text-sm">{picked.size} selected</span>
          <span className="flex items-center gap-2">
            <button className={btn("ghost", "sm")} onClick={() => setPicked(new Set())}>Clear</button>
            <Link href={drillHref} className={btn("accent", "md")}>Drill {picked.size}</Link>
          </span>
        </div>
      )}

      {open && <CasePanel key={open} set={set} id={open} stats={of(open)} canSave={Boolean(userId)} onSave={setAlg} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CasePanel({ set, id, stats, canSave, onSave, onClose }: {
  set: CaseSetId; id: string; stats: CaseStats; canSave: boolean;
  onSave: (id: string, alg: string) => Promise<string | null>; onClose: () => void;
}) {
  const c = SETS[set].cases.find((x) => x.id === id)!;
  const [draft, setDraft] = useState(stats.alg ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => setMsg((await onSave(id, draft)) ?? (draft.trim() ? "Saved: it solves the case." : "Cleared."));
  return (
    <section className={`${card} sticky bottom-4 flex flex-col gap-3 p-5 shadow-lg`} data-testid="case-panel">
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
    </section>
  );
}
