import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" }, // no other site can show the app inside its own page
          { key: "Referrer-Policy", value: "same-origin" }, // approval links are not passed on to other sites
        ],
      },
    ];
  },
  experimental: {
    // Brief material and music uploads go up to 4 MB (Vercel's own request limit is 4.5 MB).
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
