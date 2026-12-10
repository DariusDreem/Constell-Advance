import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev badge would sit on top of the account buttons, bottom-left.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // The site cannot be embedded in another site's frame (clickjacking).
          // The Content-Security-Policy, which also forbids frames, is set per
          // request by proxy.ts (pages and API) and app/api/docs/route.ts.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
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
