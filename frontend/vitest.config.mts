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
      // Measured 2026-12-14: statements 24.2, branches 24.6, functions 16.9, lines 23.0.
      thresholds: { statements: 24, branches: 24, functions: 16, lines: 22 },
    },
  },
});
