import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@manifest/ui", "@manifest/db", "@manifest/types", "@manifest/config"],
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
