import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@novara/config",
    "@novara/database",
    "@novara/scraper",
    "@novara/shared",
    "@novara/storage",
    "@novara/validation",
  ],
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/api/:path*",
          destination: "http://127.0.0.1:5000/api/:path*",
        },
      ],
    };
  },
};

export default nextConfig;
