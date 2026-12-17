import Link from "next/link";

/** A player's name linking to their profile; plain text when there's no profile (deleted player). */
export function PlayerLink({ username, children, testId }: { username: string | null | undefined; children: React.ReactNode; testId?: string }) {
  if (!username) return <span>{children}</span>;
  return (
    <Link href={`/u/${encodeURIComponent(username)}`} className="link" data-testid={testId}>
      {children}
    </Link>
  );
}
