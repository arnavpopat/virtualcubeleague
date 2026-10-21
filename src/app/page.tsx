import Link from "next/link";

// Placeholder home; the real landing page with a demo cube is Phase 7.
export default function Home() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-24">
      <h1 className="text-4xl font-semibold">VirtualCubeLeague</h1>
      <p className="text-neutral-500">Solve a virtual 3x3 cube on your keyboard. Ranked matches are coming soon.</p>
      <Link href="/solo" className="self-start rounded bg-neutral-900 px-5 py-2.5 text-white dark:bg-white dark:text-black">
        Practice solo
      </Link>
    </div>
  );
}
