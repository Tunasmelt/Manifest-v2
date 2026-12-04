import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@manifest/ui", "@manifest/db", "@manifest/types", "@manifest/config"],
  // Next 16 dev writes AGENTS.md otherwise; the repo's agent rules live in CLAUDE.md.
  agentRules: false,
  experimental: { serverActions: { bodySizeLimit: "11mb" }, agentUpgrade: false },
};

export default nextConfig;
