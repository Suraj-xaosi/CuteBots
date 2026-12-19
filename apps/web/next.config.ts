import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: ["localhost:3000"],
    },
  },
  transpilePackages: [
    "@workspace/db",
    "@workspace/ui",
  ],
}

export default nextConfig
