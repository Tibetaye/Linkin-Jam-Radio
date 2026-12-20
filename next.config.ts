import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Brief material and music uploads go up to 4 MB (Vercel's own request limit is 4.5 MB).
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
