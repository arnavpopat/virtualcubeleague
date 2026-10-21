"use client";

import { useState } from "react";

/** Danger zone: type your username (or email) to confirm, then delete everything. */
export function DeleteAccount({ confirmWith }: { confirmWith: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === confirmWith.toLowerCase();

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: typed }),
    }).catch(() => null);
    if (res?.ok) {
      window.location.assign("/?deleted=1"); // full reload: drop every client-side session
      return;
    }
    setBusy(false);
    setError("Couldn't delete your account. Try again, or email support@virtualcubeleague.com.");
  };

  if (!open) {
    return (
      <button className="self-start text-sm text-red-500 underline" onClick={() => setOpen(true)} data-testid="delete-open">
        Delete account…
      </button>
    );
  }
  return (
    <div className="flex max-w-sm flex-col gap-3 rounded border border-red-500/40 p-4" data-testid="delete-account">
      <p className="text-sm">
        This permanently deletes your account, settings, solo history and rating. Finished ranked matches stay in your
        opponents&apos; histories as &quot;deleted player&quot;. This can&apos;t be undone.
      </p>
      <label className="flex flex-col gap-1 text-sm">
        Type <span className="font-mono font-semibold">{confirmWith}</span> to confirm
        <input
          value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirm account deletion"
          className="rounded border border-neutral-500/40 bg-transparent px-3 py-2 font-mono"
        />
      </label>
      <div className="flex gap-3">
        <button
          onClick={remove} disabled={!matches || busy} data-testid="delete-confirm"
          className="rounded bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Deleting…" : "Delete my account"}
        </button>
        <button className="text-sm underline" onClick={() => { setOpen(false); setTyped(""); }}>Cancel</button>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </div>
  );
}
