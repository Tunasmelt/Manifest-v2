import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@manifest/ui", "@manifest/db", "@manifest/types", "@manifest/config"],
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
};

export default nextConfig;
