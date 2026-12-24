import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  transpilePackages: [
    "@sceneflow/db",
    "@sceneflow/timeline-schema",
    "@sceneflow/provider-router",
    "@sceneflow/director",
    "@sceneflow/remotion-templates",
  ],
};

export default nextConfig;
