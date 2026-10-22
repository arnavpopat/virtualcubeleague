"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useHydrated } from "@/lib/useHydrated";
import { btn } from "@/components/ui";

const ERRORS: Record<string, string> = {
  "guests cannot create rooms": "Guests can join rooms but can't create them. Sign in with email.",
  "rate limited": "You've created a lot of rooms recently. Try again in a bit.",
};

/** "Challenge a friend": create a live room (single solve; the host can change the format there) and go to it. */
export function ChallengeFriend({ className = "" }: { className?: string }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await createClient().rpc("room_create", { p_format: "single" });
    if (e || !data) {
      setError(ERRORS[e?.message ?? ""] ?? "Couldn't create a room.");
      setBusy(false);
      return;
    }
    router.push(`/r/${data}`);
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={create} disabled={busy || !hydrated} data-testid="create-room"
        className={btn("friend", "lg", `w-full ${className}`)}
      >
        <FriendsIcon />
        {busy ? "Creating room…" : "Challenge a friend"}
      </button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

function FriendsIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </svg>
  );
}
