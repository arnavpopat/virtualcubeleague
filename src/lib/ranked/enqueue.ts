"use client";

import { createClient } from "@/lib/supabase/client";

const ERRORS: Record<string, string> = {
  "scramble pool empty": "No scrambles are available right now. Try again in a minute.",
  "guests cannot play ranked": "Guest accounts can't play ranked.",
};

/** Join a nearby open match or create one. Returns the match id, or an error message. */
export async function enqueueRanked(): Promise<{ id: string } | { error: string }> {
  const { data, error } = await createClient().rpc("ranked_enqueue", {});
  if (error || !data) return { error: ERRORS[error?.message ?? ""] ?? "Couldn't find a match. Try again." };
  return { id: data };
}
