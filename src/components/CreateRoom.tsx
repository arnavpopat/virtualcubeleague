"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Format } from "@/lib/live/scoring";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";

const ERRORS: Record<string, string> = {
  "guests cannot create rooms": "Guests can join rooms but can't create them. Sign in with email.",
  "rate limited": "You've created a lot of rooms recently. Try again in a bit.",
};

/** "Play a friend": create a live room and go to it (its page has the invite link). */
export function CreateRoom() {
  const router = useRouter();
  const hydrated = useHydrated();
  const [format, setFormat] = useState<Format>("single");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await createClient().rpc("room_create", { p_format: format });
    if (e || !data) {
      setError(ERRORS[e?.message ?? ""] ?? "Couldn't create a room.");
      setBusy(false);
      return;
    }
    router.push(`/r/${data}`);
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-neutral-500/20 p-4">
      <h2 className="text-lg font-semibold">Play a friend</h2>
      <p className="text-sm text-neutral-500">Create a live room and send the link. Race in real time. Unrated.</p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as Format)}
          className="rounded border border-neutral-500/40 bg-transparent px-2 py-2 text-sm"
        >
          <option value="single">Single solve</option>
          <option value="bo3">Best of 3</option>
          <option value="ao5">Average of 5</option>
        </select>
        <button
          onClick={create} disabled={busy || !hydrated} data-testid="create-room"
          className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-60 dark:bg-white dark:text-black"
        >
          {busy ? "Creating…" : "Create room"}
        </button>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
    </section>
  );
}
