"use client";

// profiles.settings is shared by several writers (solve settings, theme, Weekly "Notify me"),
// so each one merges its keys in rather than replacing the object and erasing the others'.
import type { Json } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

export async function patchProfileSettings(userId: string, patch: Record<string, Json>, columns: { keymap?: Json } = {}) {
  const supabase = createClient();
  const { data } = await supabase.from("profiles").select("settings").eq("id", userId).single();
  const current = data?.settings && typeof data.settings === "object" && !Array.isArray(data.settings) ? data.settings : {};
  await supabase.from("profiles").update({ ...columns, settings: { ...current, ...patch } }).eq("id", userId);
}
