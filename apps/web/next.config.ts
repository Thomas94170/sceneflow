import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@sceneflow/timeline-schema",
    "@sceneflow/provider-router",
    "@sceneflow/director",
    "@sceneflow/remotion-templates",
  ],
};

export default nextConfig;
