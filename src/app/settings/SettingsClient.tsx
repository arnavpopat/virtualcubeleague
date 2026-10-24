"use client";

import { useEffect, useState } from "react";
import { ALL_MOVES, DEFAULT_KEYMAP } from "@/engine";
import { keymapOf } from "@/lib/settings";
import { useSettings } from "@/lib/useSettings";
import { DEFAULT_COLORS, MAX_ANIMATION_MS } from "@/renderer/constants";
import { KeyLabel } from "@/components/KeyLabel";
import { AccountSection } from "./AccountSection";
import { PremiumSection } from "./PremiumSection";
import { Appearance } from "./Appearance";
import { btn, select } from "@/components/ui";

const FACE_NAMES = ["U (top)", "R (right)", "F (front)", "D (bottom)", "L (left)", "B (back)"];
// Keys the app itself uses; never bindable to moves.
const RESERVED = new Set(["Space", "Escape", "Backquote", "Tab", "Enter"]);

export function SettingsClient() {
  const { settings, update, loaded } = useSettings();
  const [capturing, setCapturing] = useState(false);
  const [captureMove, setCaptureMove] = useState("R");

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
      <h1 className="text-2xl">Settings</h1>
      <p className="text-sm text-muted">Saved in this browser, and to your account when you&apos;re signed in.</p>

      <AccountSection />
      <PremiumSection />

      <Appearance />

      <section className="flex flex-col gap-3">
        <h2 className="text-lg">Animation</h2>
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
        <h2 className="text-lg">Colors</h2>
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
        <button className={btn("ghost", "sm", "self-start")} onClick={() => update({ ...settings, colors: [...DEFAULT_COLORS] })}>
          Reset colors
        </button>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg">Keys</h2>
        <p className="text-sm text-muted">
          {isDefault ? "Using the cstimer default layout." : "Custom layout."} Keys are matched by position, so the
          layout stays under the same fingers on any keyboard language.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Bind a key to</span>
          <select value={captureMove} onChange={(e) => setCaptureMove(e.target.value)} className={select}>
            {ALL_MOVES.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button
            className={btn("secondary", "md")}
            onClick={() => setCapturing(true)}
          >
            {capturing ? "Press a key… (Esc cancels)" : "Choose key"}
          </button>
          {!isDefault && (
            <button className={btn("ghost", "md")} onClick={() => update({ ...settings, keymap: null })}>
              Reset to cstimer default
            </button>
          )}
        </div>
        <table className="w-full max-w-md text-sm">
          <thead>
            <tr className="text-left text-muted"><th className="py-1">Key</th><th>Move</th><th /></tr>
          </thead>
          <tbody>
            {rows.map(([code, move]) => (
              <tr key={code} className="border-t border-line">
                <td className="py-1"><KeyLabel code={code} /></td>
                <td className="font-mono">{move}</td>
                <td className="text-right">
                  <button
                    className={btn("ghost", "sm")}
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
        <p className="text-xs text-muted">{Object.keys(DEFAULT_KEYMAP).length} keys in the default layout.</p>
      </section>
    </div>
  );
}
