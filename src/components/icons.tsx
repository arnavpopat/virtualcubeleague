// Small inline icons (currentColor, 1em by default).
type IconProps = { className?: string; size?: number };

export function Crown({ className = "", size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M2.5 7.5 7 12l5-7 5 7 4.5-4.5L19.5 18h-15z" />
      <path d="M5 21h14" />
    </svg>
  );
}

export function Trophy({ className = "", size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M7 4h10v5a5 5 0 0 1-10 0z" />
      <path d="M7 6H4.5a2.5 2.5 0 0 0 2.6 4M17 6h2.5a2.5 2.5 0 0 1-2.6 4" />
      <path d="M12 14v3M8 20h8l-1-3H9z" />
    </svg>
  );
}

export function ChevronRight({ className = "", size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function CubeMark({ className = "", size = 22 }: IconProps) {
  // 3x3 face, two warm accents: the site's mark.
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" className={className} aria-hidden>
      {cells.map((i) => (
        <rect key={i} x={1 + (i % 3) * 9.67} y={1 + Math.floor(i / 3) * 9.67} width="8.3" height="8.3" rx="2"
          fill={i === 4 ? "var(--accent)" : i === 0 ? "var(--fg)" : "var(--line-strong)"} />
      ))}
    </svg>
  );
}
