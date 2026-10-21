import { describe, expect, it } from "vitest";
import { DEFAULT_KEYMAP, moveForKey, resolveKeymap } from "@/engine";

describe("default keymap (cstimer)", () => {
  // Checked against cstimer twistynnn.js generateCubeKeyMapping (commit 2547d82).
  it.each([
    ["KeyI", "R"], ["KeyK", "R'"], ["KeyD", "L"], ["KeyE", "L'"],
    ["KeyJ", "U"], ["KeyF", "U'"], ["KeyH", "F"], ["KeyG", "F'"],
    ["KeyW", "B"], ["KeyO", "B'"], ["KeyS", "D"], ["KeyL", "D'"],
    ["KeyU", "r"], ["KeyM", "r'"], ["KeyV", "l"], ["KeyR", "l'"],
    ["KeyT", "x"], ["KeyY", "x"], ["KeyN", "x'"], ["KeyB", "x'"],
    ["Semicolon", "y"], ["KeyA", "y'"], ["KeyP", "z"], ["KeyQ", "z'"],
    ["KeyX", "M'"], ["Period", "M'"], ["Digit5", "M"], ["Digit6", "M"],
    ["Digit2", "E"], ["Digit9", "E'"], ["Digit0", "S"], ["Digit1", "S'"],
    ["Comma", "u"], ["KeyC", "u'"], ["KeyZ", "d"], ["Slash", "d'"],
  ])("%s → %s", (code, move) => {
    expect(DEFAULT_KEYMAP[code]).toBe(move);
  });

  it("has exactly the cstimer bindings and no double-turn keys", () => {
    expect(Object.keys(DEFAULT_KEYMAP)).toHaveLength(36);
    expect(Object.values(DEFAULT_KEYMAP).some((m) => m.endsWith("2"))).toBe(false);
  });
});

describe("moveForKey", () => {
  it("maps a plain keydown", () => {
    expect(moveForKey(DEFAULT_KEYMAP, { code: "KeyI" })).toBe("R");
  });

  it("ignores auto-repeat and browser shortcuts", () => {
    expect(moveForKey(DEFAULT_KEYMAP, { code: "KeyI", repeat: true })).toBeNull();
    expect(moveForKey(DEFAULT_KEYMAP, { code: "KeyI", ctrlKey: true })).toBeNull();
    expect(moveForKey(DEFAULT_KEYMAP, { code: "KeyI", metaKey: true })).toBeNull();
    expect(moveForKey(DEFAULT_KEYMAP, { code: "KeyI", altKey: true })).toBeNull();
  });

  it("returns null for unmapped keys, including prototype names", () => {
    expect(moveForKey(DEFAULT_KEYMAP, { code: "Digit3" })).toBeNull();
    expect(moveForKey(DEFAULT_KEYMAP, { code: "toString" })).toBeNull();
  });
});

describe("resolveKeymap", () => {
  it("falls back to the default for null, arrays and non-objects", () => {
    expect(resolveKeymap(null)).toBe(DEFAULT_KEYMAP);
    expect(resolveKeymap(undefined)).toBe(DEFAULT_KEYMAP);
    expect(resolveKeymap("KeyI")).toBe(DEFAULT_KEYMAP);
    expect(resolveKeymap(["R"])).toBe(DEFAULT_KEYMAP);
  });

  it("uses a stored map, normalizing moves and dropping invalid entries", () => {
    const map = resolveKeymap({
      KeyI: "Rw'", KeyK: "R2'", "bad code!": "R", KeyQ: 7, KeyP: "nope",
    });
    expect(map).toEqual({ KeyI: "r'", KeyK: "R2" });
    expect(Object.isFrozen(map)).toBe(true);
  });
});
