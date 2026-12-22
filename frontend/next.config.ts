import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// The browser only ever talks to this Next.js origin. /api/* and /health are
// forwarded to FastAPI, so there is no CORS and the session cookie can stay
// SameSite=Lax. BACKEND_URL is the backend's address as seen from this server
// (localhost in dev, the compose service name in Docker).
const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

// Offline data saved on the phone is only reused while the API types are the
// same (src/lib/persist.ts), so it is tagged with a hash of them.
const apiShape = createHash("sha256")
  .update(readFileSync("src/lib/api/schema.d.ts"))
  .digest("hex")
  .slice(0, 12);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_API_SHAPE: apiShape },
  // The build writes a self-contained server (.next/standalone) with only the
  // node_modules it really uses. The Docker image ships just that (Phase 3).
  // Note: rewrites() runs at build time, so BACKEND_URL is a Docker build arg.
  output: "standalone",
  // Cache Components is off on purpose: every screen is personal data behind a
  // login, fetched on the client with TanStack Query, so a prerendered static
  // shell buys little and complicates useSearchParams-driven panels.
  cacheComponents: false,
  // Keep the dev badge away from the sidebar footer and the bottom nav.
  devIndicators: false,
  // The real phone reaches the dev server through chrome://inspect port
  // forwarding (localhost:3000), so no extra dev origins are needed.
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
      { source: "/health", destination: `${backendUrl}/health` },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
