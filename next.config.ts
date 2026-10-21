import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cubing.js (scramble generation) runs server-side only and spins up its own
  // worker; load it from node_modules instead of bundling it.
  serverExternalPackages: ["cubing"],
};

export default nextConfig;
