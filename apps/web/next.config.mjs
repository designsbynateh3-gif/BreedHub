import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectDir = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Route-string type checking stays OFF at launch (opt-in), but the option now
  // lives at the top level: Next 15 ignores the deprecated
  // `experimental.typedRoutes` and warns on every build.
  typedRoutes: false,
  // This app is one workspace of a monorepo, and the machine that builds it may
  // contain unrelated lockfiles. Without an explicit root, Next can infer the
  // wrong directory and trace the wrong `node_modules` into a deployment.
  outputFileTracingRoot: resolve(projectDir, "../.."),
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "fddgdschkmwvkmofqjnq.supabase.co" },
      { protocol: "https", hostname: "*.supabase.co" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
