import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths()],
  // Vite's built-in transform handles TSX; React 17+ automatic runtime.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
    // `npm run test:coverage` (CI too). Thresholds are a floor at today's level:
    // coverage may go up, never down. Raise them when tests are added.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/test/**",
        "src/lib/api/schema.d.ts",
        "src/app/dev/**",
        "src/app/design/**",
      ],
      reporter: ["text-summary", "html", "json-summary"],
      // Measured 2026-12-14 after the review: statements 43.0, branches 39.2,
      // functions 37.3, lines 42.4 (was 24/25/17/23 before).
      thresholds: { statements: 42, branches: 38, functions: 36, lines: 41 },
    },
  },
});
