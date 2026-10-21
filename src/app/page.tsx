import Link from "next/link";

// Placeholder home; the real landing page with a demo cube is Phase 7.
export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-24">
      {deleted && (
        <p className="rounded border border-neutral-500/40 px-3 py-2 text-sm" data-testid="deleted-notice">
          Your account has been deleted.
        </p>
      )}
      <h1 className="text-4xl font-semibold">VirtualCubeLeague</h1>
      <p className="text-neutral-500">Solve a virtual 3x3 cube on your keyboard. Ranked matches are coming soon.</p>
      <Link href="/solo" className="self-start rounded bg-neutral-900 px-5 py-2.5 text-white dark:bg-white dark:text-black">
        Practice solo
      </Link>
    </div>
  );
}
