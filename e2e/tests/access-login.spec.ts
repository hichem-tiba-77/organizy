import http from "node:http";
import type { AddressInfo } from "node:net";

import { expect, test } from "@playwright/test";

import { api, uniq } from "./helpers";

/**
 * On the homelab a login page (Cloudflare Access) can stand in front of the
 * app. When that login expires, every request is redirected to another site.
 * A small proxy plays that part here.
 */
async function loginInFront(target: string) {
  let expired = false;
  let address = "";
  const listen = (server: http.Server) =>
    new Promise<number>((resolve) => server.listen(0, () => resolve((server.address() as AddressInfo).port)));

  // Another origin, without CORS headers, like the real login site.
  // Only "Continue" logs in: the app's background requests end up here too.
  const loginSite = http.createServer((req, res) => {
    if (req.url === "/continue") {
      expired = false;
      return res.writeHead(302, { Location: `${address}/` }).end();
    }
    res.setHeader("Content-Type", "text/html");
    return res.end(`<h1>Fake access login</h1><a href="/continue">Continue</a>`);
  });
  const loginPort = await listen(loginSite);

  const { hostname, port } = new URL(target);
  const proxy = http.createServer((req, res) => {
    if (expired) {
      const redirect = () => res.writeHead(302, { Location: `http://127.0.0.1:${loginPort}/login` }).end();
      // Slower than the 3 s after which the app shows its stored page.
      return req.headers["sec-fetch-mode"] === "navigate" ? setTimeout(redirect, 4_000) : redirect();
    }
    // The sandbox only accepts changes from its own address.
    const headers = { ...req.headers, ...(req.headers.origin && { origin: target }) };
    const up = http.request({ hostname, port, path: req.url, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on("error", () => res.writeHead(502).end());
    req.pipe(up);
  });
  address = `http://localhost:${await listen(proxy)}`;
  return {
    address,
    expire: () => (expired = true),
    close: () => [proxy, loginSite].forEach((s) => (s.closeAllConnections(), s.close())),
  };
}

test("an expired login in front of the app asks to log in, and keeps what was changed", async ({ page, baseURL }, info) => {
  const front = await loginInFront(baseURL!);
  const title = uniq("Access idea");
  try {
    await page.goto(`${front.address}/ideas`);
    await expect(page.getByRole("heading", { name: "Ideas", level: 1 })).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
    await page.waitForTimeout(2_000); // the saved data is written at most once a second

    front.expire();
    const input = page.getByRole("textbox").first();
    await input.fill(title);
    await input.press("Enter");
    const status = page.getByRole("status").filter({ hasText: "Your login has expired" });
    await expect(status).toBeVisible({ timeout: 20_000 });
    await expect(status).toContainText("1 change waiting to sync");
    await info.attach("expired", { body: await page.screenshot({ path: info.outputPath("expired.png") }), contentType: "image/png" });

    await status.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("heading", { name: "Fake access login" })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("link", { name: "Continue" }).click();

    await expect.poll(async () => JSON.stringify(await api(page).get("/api/ideas")), { timeout: 20_000 }).toContain(title);
    await expect(status).toBeHidden();
  } finally {
    const ideas = (await api(page).get("/api/ideas")) as { id: string }[];
    for (const i of ideas.filter((x) => JSON.stringify(x).includes(title))) await page.request.delete(`/api/ideas/${i.id}`, { headers: { Origin: new URL(baseURL!).origin } });
    front.close();
  }
});
