// Keyboard → move mapping, bound by physical key (KeyboardEvent.code). See docs/CUBE_ENGINE.md § 3.
import { normalizeMove, type Move } from "./moves";

/** `{ [KeyboardEvent.code]: Move }` */
export type Keymap = Readonly<Record<string, Move>>;

/**
 * cstimer's default virtual-cube bindings (checked against cstimer source,
 * twistynnn.js generateCubeKeyMapping, commit 2547d82). Facts only, no code copied.
 * Not supported: cstimer's 3/4/7/8 keys toggle the outer-turn keys to wide turns
 * (space resets). This map is stateless; those keys are unbound here.
 */
export const DEFAULT_KEYMAP: Keymap = Object.freeze({
  KeyI: "R", KeyK: "R'",
  KeyD: "L", KeyE: "L'",
  KeyJ: "U", KeyF: "U'",
  KeyH: "F", KeyG: "F'",
  KeyW: "B", KeyO: "B'",
  KeyS: "D", KeyL: "D'",
  KeyU: "r", KeyM: "r'",
  KeyV: "l", KeyR: "l'",
  KeyT: "x", KeyY: "x",
  KeyN: "x'", KeyB: "x'",
  Semicolon: "y", KeyA: "y'",
  KeyP: "z", KeyQ: "z'",
  KeyX: "M'", Period: "M'",
  Digit5: "M", Digit6: "M",
  Digit2: "E", Digit9: "E'",
  Digit0: "S", Digit1: "S'",
  Comma: "u", KeyC: "u'",
  KeyZ: "d", Slash: "d'",
});

const CODE = /^[A-Za-z0-9]{1,32}$/;

/**
 * A user's stored keymap (profiles.keymap). null / non-object → cstimer default.
 * Otherwise the stored map replaces the default; invalid entries are dropped.
 */
export function resolveKeymap(stored: unknown): Keymap {
  if (stored === null || typeof stored !== "object" || Array.isArray(stored)) return DEFAULT_KEYMAP;
  const out: Record<string, Move> = {};
  for (const [code, move] of Object.entries(stored)) {
    if (!CODE.test(code) || typeof move !== "string") continue;
    try {
      out[code] = normalizeMove(move);
    } catch {
      // drop unknown moves
    }
  }
  return Object.freeze(out);
}

/** The subset of KeyboardEvent the engine needs (no DOM types in src/engine). */
export interface KeyLike {
  code: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/** The move for a keydown, or null (unmapped, auto-repeat, or a browser shortcut). */
export function moveForKey(map: Keymap, e: KeyLike): Move | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  return Object.hasOwn(map, e.code) ? map[e.code] : null;
}
