import { chromium, type FullConfig } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const STATE = path.join(here, ".auth", "state.json");

/** The sandbox password: E2E_PASSWORD, else ../.sandbox/password (written by
 * scripts/sandbox.py). Never printed. */
export function sandboxPassword(): string {
  if (process.env.E2E_PASSWORD) return process.env.E2E_PASSWORD;
  const file = path.join(here, "..", ".sandbox", "password");
  if (!existsSync(file)) {
    throw new Error("No sandbox password: run `uv run --project backend python scripts/sandbox.py up` first.");
  }
  return readFileSync(file, "utf8").trim();
}

/** Log in once through the real login page and save the session cookie.
 * Reuses a saved session while it is still valid, so repeated runs don't hit
 * the 5-logins-per-minute limit. */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!;
  mkdirSync(path.dirname(STATE), { recursive: true });
  const browser = await chromium.launch();
  try {
    if (existsSync(STATE)) {
      const context = await browser.newContext({ baseURL, storageState: STATE });
      const me = await context.request.get("/api/auth/me");
      await context.close();
      if (me.ok()) return;
    }
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("Password", { exact: true }).fill(sandboxPassword());
    await page.getByRole("button", { name: "Log in" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"));
    await context.storageState({ path: STATE });
    await context.close();
  } finally {
    await browser.close();
  }
}
