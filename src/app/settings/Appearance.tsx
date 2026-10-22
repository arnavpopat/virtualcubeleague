"use client";

import { THEMES, type ThemePref, setTheme, useTheme } from "@/lib/theme";
import { pill } from "@/components/ui";

const LABEL: Record<ThemePref, string> = { dark: "Dark", light: "Light", system: "Match my device" };

export function Appearance() {
  const theme = useTheme();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg">Appearance</h2>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            key={t} role="radio" aria-checked={theme === t} onClick={() => void setTheme(t)} data-testid={`theme-${t}`}
            className={pill(theme === t)}
          >
            {LABEL[t]}
          </button>
        ))}
      </div>
    </section>
  );
}
