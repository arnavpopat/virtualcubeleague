import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { Logo } from "@/components/icons";
import { NavLinks } from "@/components/NavLinks";
import { ResultToasts } from "@/components/ResultToasts";
import { ThemeToggle } from "@/components/ThemeToggle";
import { premiumEnabled } from "@/lib/billing/stripe";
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
      {/* Browser extensions (e.g. Grammarly) add attributes to <body> before React loads. */}
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-screen antialiased`} suppressHydrationWarning>
        <header className="sticky top-0 z-30 border-b border-line bg-bg/75 backdrop-blur-xl backdrop-saturate-150">
          <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-sm sm:h-14 sm:flex-nowrap sm:gap-x-3 sm:py-0">
            <Link href="/" className="mr-3 flex shrink-0 items-center gap-2.5 text-[15px] font-semibold tracking-[-0.02em] transition-opacity hover:opacity-80 active:opacity-60">
              <Logo size={26} />
              <span className="hidden sm:inline">VirtualCubeLeague</span>
            </Link>
            <NavLinks />
            <UserMenu />
            <ThemeToggle />
          </nav>
        </header>
        <main>{children}</main>
        <footer className="mx-auto mt-24 flex max-w-6xl items-center gap-6 border-t border-line px-4 py-8 text-xs text-muted">
          <span className="flex items-center gap-2"><Logo size={14} />© VirtualCubeLeague</span>
          <span className="flex-1" />
          {premiumEnabled() && <Link href="/premium" className="transition-colors hover:text-fg">Premium</Link>}
          <Link href="/privacy" className="transition-colors hover:text-fg">Privacy</Link>
          <Link href="/terms" className="transition-colors hover:text-fg">Terms</Link>
        </footer>
        <ResultToasts />
        {/* Vercel Web Analytics: cookieless page views (see the privacy policy). */}
        <Analytics />
      </body>
    </html>
  );
}
