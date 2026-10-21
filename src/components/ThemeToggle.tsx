"use client";

import { type ThemePref, setTheme, useTheme } from "@/lib/theme";

const NEXT: Record<ThemePref, ThemePref> = { dark: "light", light: "system", system: "dark" };
const LABEL: Record<ThemePref, string> = { dark: "Dark", light: "Light", system: "System" };

function Icon({ theme }: { theme: ThemePref }) {
  if (theme === "dark") return <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />;
  if (theme === "light") {
    return (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </>
    );
  }
  return (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  );
}

/** Header button: Dark → Light → System. */
export function ThemeToggle() {
  const theme = useTheme();
  return (
    <button
      onClick={() => void setTheme(NEXT[theme])}
      title={`Theme: ${LABEL[theme]} (click to change)`}
      aria-label={`Theme: ${LABEL[theme]}. Switch to ${LABEL[NEXT[theme]]}`}
      data-testid="theme-toggle" data-theme-pref={theme}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-[background-color,color,transform] duration-150 hover:bg-surface-2 hover:text-fg active:scale-90"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <Icon theme={theme} />
      </svg>
    </button>
  );
}
