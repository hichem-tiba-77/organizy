import tsconfigPaths from "vite-tsconfig-paths";
import { configDefaults, defineConfig } from "vitest/config";

// Pure logic tests: they run in plain Node, without the fake browser (jsdom),
// which is most of the test time. Add a file here only if neither the test nor
// the code it imports uses window, document, navigator or storage: such code
// often checks `typeof window` and would silently take another path in Node.
// Every other test, new ones included, runs in the "browser" project.
const LOGIC_TESTS = [
  "src/components/chars-left.test.ts",
  "src/features/home/logic.test.ts",
  "src/features/ideas/logic.test.ts",
  "src/features/palette/parse.test.ts",
  "src/features/people/logic.test.ts",
  "src/features/spaces/logic.test.ts",
  "src/features/tasks/logic.test.ts",
  "src/features/today/logic.test.ts",
  "src/lib/board.test.ts",
  "src/lib/dates.test.ts",
  "src/lib/hidden.test.ts",
  "src/lib/recurrence.test.ts",
  "src/lib/share.test.ts",
  "src/lib/shortcuts.test.ts",
  "src/lib/swipe.test.ts",
  "src/lib/utils.test.ts",
];

export default defineConfig({
  plugins: [tsconfigPaths()],
  // Vite's built-in transform handles TSX; React 17+ automatic runtime.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    css: false,
    projects: [
      {
        extends: true,
        test: { name: "logic", environment: "node", include: LOGIC_TESTS },
      },
      {
        extends: true,
        test: {
          name: "browser",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: [...configDefaults.exclude, ...LOGIC_TESTS],
        },
      },
    ],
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
