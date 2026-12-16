"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Crown } from "./icons";

const LINKS = [
  { href: "/ranked", label: "Ranked", ranked: true },
  { href: "/daily", label: "Daily" },
  { href: "/solo", label: "Solo" },
  { href: "/trainer", label: "Trainer" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/settings", label: "Settings" },
];

const item =
  "inline-flex h-8 select-none items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-[background-color,color,box-shadow,transform] duration-200 ease-fluid active:scale-[0.96]";

// Ranked is the one to play: an accent pill (solid on its own pages), set a little apart.
const ranked = {
  idle: "mr-1.5 bg-accent/10 text-accent ring-1 ring-inset ring-accent/30 hover:bg-accent/15 hover:ring-accent/50",
  active: "mr-1.5 bg-accent text-accent-fg ring-1 ring-inset ring-accent shadow-[0_4px_16px_-6px_color-mix(in_srgb,var(--accent)_70%,transparent)]",
};

/** Main nav; the current section is highlighted. On phones it wraps to its own row under the logo. */
export function NavLinks() {
  const path = usePathname();
  return (
    <div className="order-last -mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={`${item} ${
              l.ranked ? (active ? ranked.active : ranked.idle) : active ? "bg-surface-2 text-fg" : "text-muted hover:text-fg"
            }`}
            data-testid={l.ranked ? "nav-ranked" : undefined}
          >
            {l.ranked && <Crown size={15} />}
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}
