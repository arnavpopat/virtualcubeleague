"use client";

import { useActionState } from "react";
import { USERNAME_HINT } from "@/lib/username";
import { type ClaimState, claimUsername } from "./actions";

export function UsernameForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(claimUsername, { error: null });
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <input
        name="username" required autoFocus autoComplete="username" minLength={3} maxLength={20}
        pattern="[A-Za-z0-9_]{3,20}" placeholder="username"
        className="rounded border border-neutral-500/40 bg-transparent px-3 py-2 font-mono"
      />
      <p className="text-xs text-neutral-500">{USERNAME_HINT}. This is public and shows on leaderboards.</p>
      <button
        type="submit" disabled={pending}
        className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black"
      >
        {pending ? "Saving…" : "Continue"}
      </button>
      {state.error && <p className="text-sm text-red-500" data-testid="username-error">{state.error}</p>}
    </form>
  );
}
