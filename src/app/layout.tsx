import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { ResultToasts } from "@/components/ResultToasts";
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
  title: "VirtualCubeLeague",
  description: "Ranked 1v1 virtual speedcubing on your keyboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-screen antialiased`}>
        <header className="border-b border-neutral-500/20">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold">VirtualCubeLeague</Link>
            <Link href="/ranked">Ranked</Link>
            <Link href="/solo">Solo</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <Link href="/settings">Settings</Link>
            <UserMenu />
          </nav>
        </header>
        <main>{children}</main>
        <ResultToasts />
      </body>
    </html>
  );
}
