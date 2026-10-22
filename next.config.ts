import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Separate output dirs let e2e tests (.next-e2e) and verification builds
  // (.next-build) run without clobbering a developer's running `next dev`.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // cubing.js (scramble generation) runs server-side only and spins up its own
  // worker; load it from node_modules instead of bundling it.
  serverExternalPackages: ["cubing"],
  // The per-match link-preview image reads the logo from public/ at request time.
  outputFileTracingIncludes: {
    "/share/[match]/[username]/opengraph-image": ["./public/logo-mark.png"],
  },
};

export default nextConfig;
