"use client";

// Keyboard cheat sheet (press ?): the player's current bindings, grouped by move.
import { useEffect } from "react";
import { ALL_MOVES, type Keymap } from "@/engine";
import { KeyLabel } from "./KeyLabel";

const GROUPS: { title: string; test: (m: string) => boolean }[] = [
  { title: "Face turns", test: (m) => /^[URFDLB]/.test(m) },
  { title: "Wide turns", test: (m) => /^[urfdlb]/.test(m) },
  { title: "Slices", test: (m) => /^[MES]/.test(m) },
  { title: "Rotations", test: (m) => /^[xyz]/.test(m) },
];

export function KeyHelp({ keymap, onClose }: { keymap: Keymap; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "?") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [onClose]);

  const keysFor = (m: string) => Object.entries(keymap).filter(([, mv]) => mv === m).map(([code]) => code);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" onClick={onClose} data-testid="key-help">
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-neutral-500/30 bg-[var(--background)] p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-label="Keyboard shortcuts"
      >
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Keys</h2>
          <span className="text-xs text-neutral-500">Esc or ? to close · change them in Settings</span>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {GROUPS.map((g) => {
            const moves = ALL_MOVES.filter((m) => g.test(m) && keysFor(m).length > 0);
            if (!moves.length) return null;
            return (
              <section key={g.title}>
                <h3 className="mb-2 text-sm text-neutral-500">{g.title}</h3>
                <ul className="flex flex-col gap-1 text-sm">
                  {moves.map((m) => (
                    <li key={m} className="flex items-center justify-between gap-3">
                      <span className="font-mono">{m}</span>
                      <span className="flex gap-1">{keysFor(m).map((c) => <KeyLabel key={c} code={c} />)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-neutral-500">Double turns: press the key twice. Solo: Space scrambles, Esc resets.</p>
      </div>
    </div>
  );
}
