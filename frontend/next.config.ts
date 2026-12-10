import type { NextConfig } from "next";

// The browser only ever talks to this Next.js origin. /api/* and /health are
// forwarded to FastAPI, so there is no CORS and the session cookie can stay
// SameSite=Lax. BACKEND_URL is the backend's address as seen from this server
// (localhost in dev, the compose service name in Docker).
const backendUrl = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // Cache Components is off on purpose: every screen is personal data behind a
  // login, fetched on the client with TanStack Query, so a prerendered static
  // shell buys little and complicates useSearchParams-driven panels.
  cacheComponents: false,
  // Keep the dev badge away from the sidebar footer and the bottom nav.
  devIndicators: { position: "top-right" },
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
