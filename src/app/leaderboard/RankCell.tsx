import { Crown } from "@/components/icons";

// Places 1–3 get a filled crown: gold, silver, bronze.
const PODIUM = [
  { color: "text-gold", label: "1st" },
  { color: "text-silver", label: "2nd" },
  { color: "text-bronze", label: "3rd" },
] as const;

export function RankCell({ place }: { place: number }) {
  const podium = PODIUM[place - 1];
  return (
    <td className="w-10 py-2 pr-2 text-muted" data-place={place}>
      {podium ? (
        <span className={`inline-flex items-center ${podium.color}`} title={podium.label} data-testid={`crown-${place}`}>
          <Crown size={18} className="fill-current" />
          <span className="sr-only">{place}</span>
        </span>
      ) : (
        place
      )}
    </td>
  );
}
