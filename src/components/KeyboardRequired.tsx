"use client";

import { confirmKeyboard } from "@/lib/keyboardRequired";

/** Shown over solve surfaces on touch-only devices. */
export function KeyboardRequired() {
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg bg-[var(--background)]/95 p-6 text-center"
      data-testid="keyboard-required"
    >
      <p className="text-lg font-semibold">Desktop keyboard required</p>
      <p className="max-w-xs text-sm text-neutral-500">
        You solve the cube with keyboard keys. On a phone you can still check your profile, results and the leaderboard.
      </p>
      <button className="text-sm underline" onClick={confirmKeyboard} data-testid="have-keyboard">
        I have a keyboard
      </button>
    </div>
  );
}
