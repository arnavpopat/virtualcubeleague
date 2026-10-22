"use client";

// "Challenge a friend": make a /c/[code] link from one of my finished solves (its scramble must
// be out of play), then share or copy it.
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { btn } from "@/components/ui";
import { ShareButton } from "./ShareButton";

const ERRORS: Record<string, string> = {
  "scramble still in play": "This scramble is still in play. Challenge with it once the match or day is over.",
  "cannot challenge with a DNF": "You can't challenge with a DNF.",
  "rate limited": "You've made a lot of challenges in the last hour. Try again later.",
};

export function ChallengeButton({ solveId, label = "Challenge a friend" }: { solveId: string; label?: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await createClient().rpc("challenge_create", { p_solve: solveId });
    setBusy(false);
    if (e || !data) setError(ERRORS[e?.message ?? ""] ?? "Couldn't create the challenge.");
    else setCode(data);
  };

  if (code) {
    const url = `${location.origin}/c/${code}`;
    return (
      <div className="flex flex-col items-center gap-2" data-testid="challenge-link" data-code={code}>
        <p className="text-sm text-muted">Send this link: whoever opens it gets your scramble and your time to beat.</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <code className="rounded-lg border border-line bg-surface-2 px-3 py-1.5 font-mono text-sm">{url.replace(/^https?:\/\//, "")}</code>
          <ShareButton url={url} title="Beat my time on VirtualCubeLeague" label="Share link" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1">
      <button onClick={create} disabled={busy} className={btn("friend", "sm")} data-testid="challenge-create">
        {busy ? "Creating…" : label}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
