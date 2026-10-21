"use client";

import { useEffect, useState } from "react";
import { ALL_MOVES, DEFAULT_KEYMAP } from "@/engine";
import { DEFAULT_SETTINGS, type Settings, keymapOf, loadSettings, saveSettings } from "@/lib/settings";
import { DEFAULT_COLORS, MAX_ANIMATION_MS } from "@/renderer/constants";
import { KeyLabel } from "@/components/KeyLabel";

const FACE_NAMES = ["U (top)", "R (right)", "F (front)", "D (bottom)", "L (left)", "B (back)"];
// Keys the app itself uses; never bindable to moves.
const RESERVED = new Set(["Space", "Escape", "Backquote", "Tab", "Enter"]);

export function SettingsClient() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [capturing, setCapturing] = useState(false);
  const [captureMove, setCaptureMove] = useState("R");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
    setLoaded(true);
  }, []);

  const update = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  const keymap = { ...keymapOf(settings) };
  const setKeymap = (km: Record<string, string>) => update({ ...settings, keymap: km });

  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      setCapturing(false);
      if (e.code === "Escape" || RESERVED.has(e.code)) return;
      setKeymap({ ...keymap, [e.code]: captureMove });
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  });

  if (!loaded) return null;
  const isDefault = settings.keymap === null;
  const rows = Object.entries(keymap).sort(([, a], [, b]) => ALL_MOVES.indexOf(a) - ALL_MOVES.indexOf(b));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <p className="text-sm text-neutral-500">Saved in this browser. Signed-in accounts will sync them later.</p>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Animation</h2>
        <label className="flex items-center gap-4 text-sm">
          <input
            type="range" min={0} max={MAX_ANIMATION_MS} step={10}
            value={settings.animationMs}
            onChange={(e) => update({ ...settings, animationMs: Number(e.target.value) })}
            className="w-64"
          />
          <span className="font-mono">{settings.animationMs === 0 ? "instant" : `${settings.animationMs} ms`}</span>
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Colors</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {settings.colors.map((c, i) => (
            <label key={i} className="flex items-center gap-2 text-sm">
              <input
                type="color" value={c}
                onChange={(e) => update({ ...settings, colors: settings.colors.map((x, j) => (j === i ? e.target.value : x)) })}
              />
              {FACE_NAMES[i]}
            </label>
          ))}
        </div>
        <button className="self-start text-sm underline" onClick={() => update({ ...settings, colors: [...DEFAULT_COLORS] })}>
          Reset colors
        </button>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Keys</h2>
        <p className="text-sm text-neutral-500">
          {isDefault ? "Using the cstimer default layout." : "Custom layout."} Keys are matched by position, so the
          layout stays under the same fingers on any keyboard language.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Bind a key to</span>
          <select value={captureMove} onChange={(e) => setCaptureMove(e.target.value)} className="rounded border border-neutral-500/40 bg-transparent px-2 py-1">
            {ALL_MOVES.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button
            className="rounded border border-neutral-500/40 px-3 py-1"
            onClick={() => setCapturing(true)}
          >
            {capturing ? "Press a key… (Esc cancels)" : "Choose key"}
          </button>
          {!isDefault && (
            <button className="underline" onClick={() => update({ ...settings, keymap: null })}>
              Reset to cstimer default
            </button>
          )}
        </div>
        <table className="w-full max-w-md text-sm">
          <thead>
            <tr className="text-left text-neutral-500"><th className="py-1">Key</th><th>Move</th><th /></tr>
          </thead>
          <tbody>
            {rows.map(([code, move]) => (
              <tr key={code} className="border-t border-neutral-500/20">
                <td className="py-1"><KeyLabel code={code} /></td>
                <td className="font-mono">{move}</td>
                <td className="text-right">
                  <button
                    className="text-neutral-500 underline"
                    onClick={() => {
                      const next = { ...keymap };
                      delete next[code];
                      setKeymap(next);
                    }}
                  >
                    unbind
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-neutral-500">{Object.keys(DEFAULT_KEYMAP).length} keys in the default layout.</p>
      </section>
    </div>
  );
}
