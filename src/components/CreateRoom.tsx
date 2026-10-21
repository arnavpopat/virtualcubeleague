"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Format } from "@/lib/live/scoring";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";
import { btn, card, select } from "@/components/ui";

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
    <section className={`${card} flex flex-col gap-3 p-6`}>
      <h2 className="text-lg">Play a friend</h2>
      <p className="text-sm text-muted">Create a live room and send the link. Race in real time. Unrated.</p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Format" value={format} onChange={(e) => setFormat(e.target.value as Format)}
          className={select}
        >
          <option value="single">Single solve</option>
          <option value="bo3">Best of 3</option>
          <option value="ao5">Average of 5</option>
        </select>
        <button
          onClick={create} disabled={busy || !hydrated} data-testid="create-room"
          className={btn("secondary", "md")}
        >
          {busy ? "Creating…" : "Create room"}
        </button>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </section>
  );
}
