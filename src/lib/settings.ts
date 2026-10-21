// Per-viewer solve settings (docs/SPEC.md § 6 /settings). Stored in
// localStorage for now; Phase 3 also persists them to profiles when signed in.
import { type Keymap, DEFAULT_KEYMAP, resolveKeymap } from "@/engine";
import { DEFAULT_ANIMATION_MS, DEFAULT_COLORS, MAX_ANIMATION_MS } from "@/renderer/constants";

export interface Settings {
  /** null = cstimer default. Otherwise replaces the default entirely. */
  keymap: Record<string, string> | null;
  /** U R F D L B */
  colors: string[];
  animationMs: number;
}

export const DEFAULT_SETTINGS: Settings = {
  keymap: null,
  colors: [...DEFAULT_COLORS],
  animationMs: DEFAULT_ANIMATION_MS,
};

const KEY = "vcl.settings";
const HEX = /^#[0-9a-f]{6}$/i;

export function parseSettings(raw: unknown): Settings {
  if (raw === null || typeof raw !== "object") return { ...DEFAULT_SETTINGS, colors: [...DEFAULT_SETTINGS.colors] };
  const r = raw as Partial<Record<keyof Settings, unknown>>;
  const keymap = r.keymap && typeof r.keymap === "object" && !Array.isArray(r.keymap)
    ? { ...resolveKeymap(r.keymap) }
    : null;
  const colors = Array.isArray(r.colors) && r.colors.length === 6 && r.colors.every((c) => typeof c === "string" && HEX.test(c))
    ? (r.colors as string[])
    : [...DEFAULT_COLORS];
  const ms = typeof r.animationMs === "number" && Number.isFinite(r.animationMs)
    ? Math.min(MAX_ANIMATION_MS, Math.max(0, Math.round(r.animationMs)))
    : DEFAULT_ANIMATION_MS;
  return { keymap, colors, animationMs: ms };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return parseSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return parseSettings(null);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage blocked (private mode etc.): settings just won't persist
  }
}

export function keymapOf(s: Settings): Keymap {
  return s.keymap ? resolveKeymap(s.keymap) : DEFAULT_KEYMAP;
}
