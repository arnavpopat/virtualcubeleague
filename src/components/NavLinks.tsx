"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Crown } from "./icons";

const LINKS = [
  { href: "/ranked", label: "Ranked", crown: true },
  { href: "/solo", label: "Solo" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/settings", label: "Settings" },
];

const item =
  "inline-flex select-none items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-[background-color,color,transform] duration-150 active:scale-[0.96]";

/** Main nav; the current section is highlighted. */
export function NavLinks() {
  const path = usePathname();
  return (
    <div className="flex items-center gap-1 overflow-x-auto">
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={`${item} ${active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"}`}
          >
            {l.crown && <Crown size={15} className={active ? "text-accent" : ""} />}
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}
