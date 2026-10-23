// Shown next to a player's name while they have Premium (profiles.premium_until > now()).
import { Heart } from "./icons";

export function SupporterBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-accent/40 px-1.5 py-px align-middle font-sans text-[11px] font-medium text-accent"
      title="Supporter: has VirtualCubeLeague Premium" data-testid="supporter-badge"
    >
      <Heart size={10} />
      {!compact && "Supporter"}
      {compact && <span className="sr-only">Supporter</span>}
    </span>
  );
}

/** premium_until from a profile row → badge or nothing. */
export function isSupporter(premiumUntil: string | null | undefined): boolean {
  return premiumUntil != null && new Date(premiumUntil).getTime() > Date.now();
}
