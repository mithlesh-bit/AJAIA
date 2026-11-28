import type { NextConfig } from "next";

// Cache Components is intentionally OFF: every page in this app is per-user
// (session cookie + access checks), so there's no static shell worth caching
// and the extra Suspense/"use cache" rules would only add risk in a timebox.
const nextConfig: NextConfig = {
  serverExternalPackages: ["mongodb-memory-server"],
  experimental: {
    // The on-disk dev cache kept serving stale globals.css after edits; correctness over speed.
    turbopackFileSystemCacheForDev: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
