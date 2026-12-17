"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn } from "@/components/ui";

export type Verdict = "approved" | "removed" | null;

/** Approve or remove a flagged solve; once decided, show the verdict with an Undo. */
export function ReviewButtons({ solveId, verdict }: { solveId: string; verdict: Verdict }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const act = async (next: Verdict) => {
    setBusy(true);
    setError(false);
    const res = await fetch("/api/admin/solves/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solve_id: solveId, verdict: next }),
    });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError(true);
  };

  return (
    <span className="inline-flex items-center gap-1.5" data-testid="review" data-verdict={verdict ?? "none"}>
      {verdict ? (
        <>
          <span className={`text-xs font-medium ${verdict === "approved" ? "text-success" : "text-danger"}`}>
            {verdict === "approved" ? "Approved" : "Removed"}
          </span>
          <button onClick={() => act(null)} disabled={busy} className={btn("ghost", "sm")} data-testid="review-undo">
            Undo
          </button>
        </>
      ) : (
        <>
          <button onClick={() => act("approved")} disabled={busy} className={btn("secondary", "sm")} data-testid="review-approve">
            Approve
          </button>
          <button onClick={() => act("removed")} disabled={busy} className={`${btn("ghost", "sm")} text-danger`} data-testid="review-remove">
            Remove
          </button>
        </>
      )}
      {error && <span className="text-xs text-danger">Failed</span>}
    </span>
  );
}
