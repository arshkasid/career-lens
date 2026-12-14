import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Native and browser-automation packages must run from node_modules, not the bundle.
  serverExternalPackages: [
    "better-sqlite3",
    "sqlite-vec",
    "playwright",
    "playwright-core",
    "unpdf",
    "mammoth",
    "linkedom",
    "@modelcontextprotocol/sdk",
  ],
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
