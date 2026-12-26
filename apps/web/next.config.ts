import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "@proofready/rules"],
  outputFileTracingIncludes: { "/app/report": ["../../packages/rules/rules/**/*.yaml"] },
  // Auth callback URLs and Server Action arguments must not enter development logs.
  logging: false,
  experimental: {
    agentUpgrade: false,
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ] }];
  },
};

export default nextConfig;
