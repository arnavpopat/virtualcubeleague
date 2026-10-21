/** "+14" / "−9" from display-rounded ratings (docs/RATING.md § Display). */
export function RatingDelta({ before, after }: { before: number; after: number }) {
  const d = Math.round(after) - Math.round(before);
  return (
    <span className={`font-mono ${d > 0 ? "text-success" : d < 0 ? "text-danger" : "text-muted"}`}>
      {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "±0"}
    </span>
  );
}
