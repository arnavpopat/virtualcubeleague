"use client";

// Shows a KeyboardEvent.code as the key's label on the user's own layout
// (navigator.keyboard.getLayoutMap where supported, else the QWERTY character).
import { useEffect, useState } from "react";

const QWERTY: Record<string, string> = {
  Semicolon: ";", Comma: ",", Period: ".", Slash: "/", Quote: "'", BracketLeft: "[",
  BracketRight: "]", Backslash: "\\", Minus: "-", Equal: "=",
};

function qwerty(code: string): string {
  if (code.startsWith("Key")) return code.slice(3).toLowerCase();
  if (code.startsWith("Digit")) return code.slice(5);
  return QWERTY[code] ?? code;
}

interface KeyboardWithLayout {
  getLayoutMap(): Promise<Map<string, string>>;
}

let layoutPromise: Promise<Map<string, string> | null> | null = null;
function layoutMap(): Promise<Map<string, string> | null> {
  if (!layoutPromise) {
    const kb = (navigator as Navigator & { keyboard?: KeyboardWithLayout }).keyboard;
    layoutPromise = kb ? kb.getLayoutMap().catch(() => null) : Promise.resolve(null);
  }
  return layoutPromise;
}

export function KeyLabel({ code }: { code: string }) {
  const [label, setLabel] = useState(qwerty(code));
  useEffect(() => {
    let alive = true;
    layoutMap().then((m) => {
      const l = m?.get(code);
      if (alive && l) setLabel(l);
    });
    return () => {
      alive = false;
    };
  }, [code]);
  return <kbd className="rounded border border-neutral-500/40 px-1.5 font-mono">{label}</kbd>;
}
