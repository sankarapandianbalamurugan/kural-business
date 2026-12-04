const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname, sep } = require("node:path");
const { chromium } = require("playwright-core");

(async () => {
  const dist = resolve("apps/web/dist");
  let updated = false;
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2",
  };
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, "http://127.0.0.1").pathname;
    const file = resolve(dist, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(dist + sep)) {
      res.writeHead(404).end();
      return;
    }
    try {
      let body = await readFile(file);
      if (updated && path === "/kural-worker.js")
        body = body
          .toString()
          .replace("kural-static-v018-1", "kural-static-qa-updated");
      res
        .writeHead(200, {
          "Content-Type": types[extname(file)] || "application/octet-stream",
          "Cache-Control": path.endsWith("kural-worker.js")
            ? "no-cache"
            : "public,max-age=0",
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--disable-dev-shm-usage", "--no-zygote", "--single-process"],
  });
  try {
    const page = await browser.newPage({ serviceWorkers: "allow" });
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await page.getByRole("button", { name: "English", exact: true }).click();
    await page.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    const keyBefore = await page.evaluate(() => caches.keys());
    assert.ok(keyBefore.includes("kural-static-v018-1"));
    updated = true;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await page
      .getByRole("button", { name: "Reload to update", exact: true })
      .click();
    await page.waitForFunction(async () => {
      if (!globalThis.caches) return false;
      const keys = await caches.keys();
      return (
        keys.includes("kural-static-qa-updated") &&
        !keys.includes("kural-static-v018-1")
      );
    });
    console.log(
      "PASS: app detects a waiting update, activates it on user action and cleans the older static cache",
    );
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
