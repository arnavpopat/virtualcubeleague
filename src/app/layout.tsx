import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { ResultToasts } from "@/components/ResultToasts";
import { ThemeToggle } from "@/components/ThemeToggle";
import { THEME_BOOT } from "@/lib/themeBoot";
import { UserMenu } from "@/components/UserMenu";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Absolute URLs for link-preview images (opengraph-image routes).
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://virtualcubeleague.com"),
  title: "VirtualCubeLeague",
  description: "Ranked 1v1 virtual speedcubing on your keyboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme defaults to dark on the server; THEME_BOOT corrects it before paint.
    <html lang="en" data-theme="dark" data-theme-pref="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-screen antialiased`}>
        <header className="border-b border-neutral-500/20">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold">VirtualCubeLeague</Link>
            <Link href="/ranked">Ranked</Link>
            <Link href="/solo">Solo</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <Link href="/settings">Settings</Link>
            <UserMenu />
            <ThemeToggle />
          </nav>
        </header>
        <main>{children}</main>
        <footer className="mx-auto flex max-w-6xl gap-4 px-4 py-8 text-xs text-neutral-500">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </footer>
        <ResultToasts />
      </body>
    </html>
  );
}
