"use client";

import { useActionState } from "react";
import { USERNAME_HINT } from "@/lib/username";
import { type ClaimState, claimUsername } from "./actions";
import { btn, input } from "@/components/ui";

export function UsernameForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(claimUsername, { error: null });
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <input
        name="username" required autoFocus autoComplete="username" minLength={3} maxLength={20}
        pattern="[A-Za-z0-9_]{3,20}" placeholder="username"
        className={`${input} font-mono`}
      />
      <p className="text-xs text-muted">{USERNAME_HINT}. This is public and shows on leaderboards.</p>
      <button
        type="submit" disabled={pending}
        className={btn("primary", "lg")}
      >
        {pending ? "Saving…" : "Continue"}
      </button>
      {state.error && <p className="text-sm text-danger" data-testid="username-error">{state.error}</p>}
    </form>
  );
}
