"use client";

// Touch-only devices can't play (keyboard-only cube, docs/SPEC.md § 7). One shared
// store so "I have a keyboard" (or any real keypress) unblocks every solve surface and
// Start / Ready button at once. Remembered per browser.
import { useSyncExternalStore } from "react";

const KEY = "vcl.hasKeyboard";
const EVENT = "vcl:keyboard";

function touchOnly(): boolean {
  return matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
}

function confirmed(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function confirmKeyboard() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // storage blocked: still unblocks this page
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key.length === 1 && !confirmed()) confirmKeyboard(); // a real keypress proves a keyboard
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener("keydown", onKey);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("keydown", onKey);
  };
}

/** true on touch-only devices until a keyboard is confirmed. Always false on the server. */
export function useKeyboardBlocked(): boolean {
  return useSyncExternalStore(subscribe, () => touchOnly() && !confirmed(), () => false);
}
