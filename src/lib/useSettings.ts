"use client";

// Settings with account sync: localStorage always; profiles.keymap/settings too
// when signed in. On first sign-in, local settings are copied to the account.
import { useCallback, useEffect, useRef, useState } from "react";
import { patchProfileSettings } from "@/lib/profileSettings";
import { type Settings, DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/client";
import { applyTheme, currentTheme, isThemePref } from "@/lib/theme";

export function useSettings(): { settings: Settings; update: (s: Settings) => void; loaded: boolean } {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [userId, setUserId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const local = loadSettings();
    setSettings(local);
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!alive) return;
      if (user) {
        setUserId(user.id);
        const { data: p } = await supabase.from("profiles").select("keymap, settings").eq("id", user.id).single();
        const remote = (p?.settings ?? {}) as Record<string, unknown>;
        if (p && (p.keymap !== null || Object.keys(remote).length > 0)) {
          const merged = parseSettings({ ...remote, keymap: p.keymap });
          if (alive) setSettings(merged);
          saveSettings(merged);
          if (isThemePref(remote.theme) && remote.theme !== currentTheme()) applyTheme(remote.theme);
        } else {
          await pushToProfile(user.id, local);
        }
      }
      if (alive) setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
    if (!userId) return;
    // Debounced: color pickers and sliders fire on every movement.
    clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(() => void pushToProfile(userId, s), 400);
  }, [userId]);

  return { settings, update, loaded };
}

async function pushToProfile(userId: string, s: Settings) {
  await patchProfileSettings(userId, { colors: s.colors, animationMs: s.animationMs, theme: currentTheme() }, { keymap: s.keymap });
}
