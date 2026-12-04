const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const url = process.env.KURAL_TEST_PWA_URL;
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.KURAL_TEST_CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--disable-dev-shm-usage", "--no-zygote", "--single-process"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "allow",
    });
    const page = await context.newPage();
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const manifest = await page.evaluate(
      async () => await (await fetch("/manifest.webmanifest")).json(),
    );
    assert.equal(manifest.display, "standalone");
    for (const icon of manifest.icons)
      assert.equal((await page.request.get(url + icon.src)).status(), 200);
    await page.reload();
    // These paths intentionally exercise the cache filter. The test does not
    // provide real tokens or business payloads.
    await page.evaluate(async () => {
      await fetch("/rest/v1/financial_activity", {
        headers: { Authorization: "Bearer synthetic-only" },
      });
      await fetch("/auth/v1/user");
      await fetch("/functions/v1/voice-draft");
    });
    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      return (
        await Promise.all(
          names.map(async (name) =>
            (await (await caches.open(name)).keys()).map(
              (request) => new URL(request.url).pathname,
            ),
          ),
        )
      ).flat();
    });
    assert.ok(cached.includes("/offline.html"));
    assert.ok(
      !cached.some(
        (path) => path === "/" || /^\/(rest|auth|functions)\//.test(path),
      ),
    );
    await context.setOffline(true);
    await page.goto(url + "/bills");
    await page
      .getByText("You're offline. Reconnect and reload to continue.", {
        exact: true,
      })
      .waitFor();
    console.log(
      "PASS: standalone manifest, icons, network-only private routes and generic offline navigation",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
