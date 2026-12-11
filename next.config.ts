import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // /access#<code>: external-auditor sign-in link. The code is only in the
  // fragment; still, never leak the URL via Referer and never cache.
  // The NCD tab moved under the "ประมาณการรายได้แยกคลินิก" group.
  async redirects() {
    return [
      { source: "/ncd", destination: "/clinic/ncd", permanent: false },
      // The screening dashboard was merged into /hospital (query ?fy= is passed through).
      { source: "/hospital/screening", destination: "/hospital", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/access",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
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
