// Tabs shared by the Stats pages.
import Link from "next/link";
import { pill } from "@/components/ui";

const TABS = [
  { href: "/stats", label: "Overview" },
  { href: "/stats/history", label: "History" },
  { href: "/stats/ranked", label: "Ranked" },
];

export function StatsNav({ active }: { active: string }) {
  return (
    <nav className="flex gap-2" aria-label="Stats">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === active ? "page" : undefined} className={pill(t.href === active)}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
