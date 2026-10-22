"use client";

// "Stats" in the header's right-hand group, next to the username; highlighted on /stats pages.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { btn } from "./ui";

export function StatsLink() {
  const path = usePathname();
  const active = path === "/stats" || path.startsWith("/stats/");
  return (
    <Link href="/stats" aria-current={active ? "page" : undefined} data-testid="nav-stats"
      className={btn("ghost", "sm", `px-2 sm:px-3 ${active ? "bg-surface-2 font-medium text-fg" : ""}`)}>
      Stats
    </Link>
  );
}
