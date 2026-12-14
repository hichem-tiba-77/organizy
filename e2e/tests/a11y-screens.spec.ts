import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Every main screen, in light and dark: an axe accessibility scan (WCAG 2.x
 * A + AA) and a full-page screenshot attached to the report (L5 + L6 of the
 * test plan). Screenshots are for eyes, not pixel diffs: the sandbox's dates
 * and data change every day.
 */
const SCREENS: { name: string; path: (page: Page) => Promise<string> }[] = [
  { name: "home", path: async () => "/" },
  { name: "today", path: async () => "/today" },
  { name: "ideas", path: async () => "/ideas" },
  { name: "people", path: async () => "/people" },
  { name: "spaces", path: async () => "/spaces" },
  {
    name: "space",
    path: async (page) => {
      const spaces = await (await page.request.get("/api/spaces")).json();
      return `/spaces/${spaces[0].id}`;
    },
  },
  {
    name: "person",
    path: async (page) => {
      const people = await (await page.request.get("/api/people")).json();
      const list = Array.isArray(people) ? people : people.items;
      return `/people/${list[0].id}`;
    },
  },
];

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, { tag: "@desktop" }, () => {
    for (const screen of SCREENS) {
      test(`${screen.name}: no serious a11y problems`, async ({ page }, testInfo) => {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await page.goto(await screen.path(page));
        await expect(page).not.toHaveURL(/\/login/);
        // Wait for data, not for skeletons: no busy skeletons left on screen.
        await expect(page.locator('[data-slot="skeleton"]')).toHaveCount(0);
        await page.waitForLoadState("networkidle");

        await testInfo.attach(`${screen.name}-${theme}.png`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: "image/png",
        });

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        const serious = results.violations.filter((v) =>
          ["serious", "critical"].includes(v.impact ?? ""),
        );
        const summary = serious.map(
          (v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`,
        );
        expect(summary, summary.join("\n")).toEqual([]);
      });
    }
  });
}
