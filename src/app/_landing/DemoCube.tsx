"use client";

// Landing-page demo: the real solve surface in free play (keys turn the cube, untimed).
import { useRef } from "react";
import { SolveSurface, type SolveSurfaceHandle } from "@/components/SolveSurface";
import { useSettings } from "@/lib/useSettings";

const HINTS: [string, string][] = [
  ["J F", "U U′"], ["I K", "R R′"], ["H G", "F F′"], ["D E", "L L′"], ["S L", "D D′"], ["W O", "B B′"],
];

export default function DemoCube() {
  const { settings } = useSettings();
  const surface = useRef<SolveSurfaceHandle>(null);
  return (
    <div className="flex flex-col items-center gap-4" data-testid="demo-cube">
      <SolveSurface ref={surface} settings={settings} freePlay timer="none" requireKeyboard={false} />
      <div className="flex flex-wrap justify-center gap-2 text-xs">
        {HINTS.map(([keys, moves]) => (
          <span key={keys} className="rounded border border-neutral-500/30 px-2 py-1">
            <span className="font-mono font-semibold uppercase">{keys}</span>
            <span className="text-neutral-500"> → {moves}</span>
          </span>
        ))}
      </div>
      <p className="text-xs text-neutral-500">
        Try it: press keys to turn the cube · <kbd>?</kbd> all keys ·{" "}
        <button className="underline" onClick={() => surface.current?.reset()}>reset</button>
      </p>
    </div>
  );
}
