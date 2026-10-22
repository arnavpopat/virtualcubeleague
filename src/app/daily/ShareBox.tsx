"use client";

// The plain-text result to paste anywhere, with a Share (mobile) / Copy (desktop) button.
import { useState } from "react";
import { btn } from "@/components/ui";

export function ShareBox({ text }: { text: string }) {
  const [done, setDone] = useState<string | null>(null);
  const share = async () => {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ text }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setDone("Copied");
    } catch {
      setDone("Select the text to copy it");
    }
  };
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-2">
      <pre className="w-full whitespace-pre-wrap rounded-xl border border-line bg-surface-2 px-4 py-3 text-left font-mono text-sm" data-testid="share-text">
        {text}
      </pre>
      <button onClick={share} className={btn("secondary", "sm")} data-testid="share-daily">{done ?? "Share result"}</button>
    </div>
  );
}
