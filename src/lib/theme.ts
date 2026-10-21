"use client";

// Theme: Dark (default) / Light / System. Applied as data-theme on <html> (Tailwind's
// dark: variant and the CSS tokens key off it). Stored per browser in "vcl.theme" (read
// by THEME_BOOT before first paint, so there's no flash) and synced to profiles.settings.
import { useSyncExternalStore } from "react";
import { loadSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_THEME, THEME_EVENT as EVENT, THEME_KEY as KEY, type ThemePref, isThemePref } from "./themeBoot";

export type { ThemePref } from "./themeBoot";
export { THEMES, isThemePref } from "./themeBoot";

export function currentTheme(): ThemePref {
  const p = typeof document !== "undefined" ? document.documentElement.dataset.themePref : undefined;
  return isThemePref(p) ? p : DEFAULT_THEME;
}

/** Apply and remember locally (no account write). */
export function applyTheme(pref: ThemePref) {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    // storage blocked: applies to this page only
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: pref }));
}

/** Apply, remember, and save to the account when signed in. */
export async function setTheme(pref: ThemePref) {
  applyTheme(pref);
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return;
  const s = loadSettings();
  await supabase.from("profiles")
    .update({ settings: { colors: s.colors, animationMs: s.animationMs, theme: pref } })
    .eq("id", user.id);
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

export function useTheme(): ThemePref {
  // The boot script applies the event first (listener registered earlier), so reads are current.
  return useSyncExternalStore(subscribe, currentTheme, () => DEFAULT_THEME);
}
