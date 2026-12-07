const { chromium } = require("playwright-core");
const { randomUUID } = require("node:crypto");
const { mkdirSync } = require("node:fs");
const assert = require("node:assert/strict");
function localOrigin(address) {
  const url = new URL(address);
  assert.equal(url.protocol, "http:");
  assert.equal(url.hostname, "127.0.0.1");
  return url.origin;
}
const api = localOrigin(process.env.KURAL_TEST_SUPABASE_URL);
const ui = localOrigin(process.env.KURAL_TEST_WEB_URL);
const key = process.env.KURAL_TEST_SUPABASE_KEY;
assert.ok(key);
async function call(path, body, token) {
  const r = await fetch(api + path, {
    method: body ? "POST" : "GET",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  assert.ok(r.ok, JSON.stringify({ path, status: r.status, code: data.code }));
  return data;
}
(async () => {
  const email = "v022-" + randomUUID().slice(0, 8) + "@example.test",
    password = randomUUID();
  const user = await call("/auth/v1/signup", { email, password });
  const token = user.access_token;
  assert.ok(token);
  await call(
    "/rest/v1/rpc/create_business",
    {
      p_request_id: randomUUID(),
      p_shop_name: "V022 Synthetic Hardware",
      p_owner_name: "QA Owner",
      p_category: "hardware",
    },
    token,
  );
  const dir = process.env.KURAL_TEST_SCREENSHOT_DIR;
  if (dir) mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.KURAL_TEST_CHROMIUM_PATH,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--single-process",
    ],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
    });
    await page.route(api + "/**", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: { ...response.headers(), "access-control-allow-origin": ui },
      });
    });
    page.on("dialog", (d) => d.dismiss());
    const button = (name) => page.getByRole("button", { name, exact: true });
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    await page.goto(ui + "/language");
    await button("English").click();
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await button("Sign in").click();
    await page.waitForURL(ui + "/");
    await button("Add New Sale").click();
    await page.waitForURL("**/transactions/new/sale");
    assert.equal(await page.getByRole("dialog").count(), 0);
    await page.goto(ui + "/items");
    await heading("No items yet").waitFor();
    if (dir)
      await page.screenshot({
        path: dir + "/01-empty-items.png",
        fullPage: true,
      });
    await button("Add New Item").click();
    await page.getByLabel("Item name", { exact: true }).fill("Cement QA");
    await page.getByLabel("Unit", { exact: true }).fill("Bag");
    await page.getByLabel("Sale price", { exact: true }).fill("45");
    await page.getByLabel("Purchase price", { exact: true }).fill("35");
    await page.getByLabel("Opening stock (optional)").fill("150");
    await button("Save").click();
    await page.waitForURL("**/transactions/new/opening_stock?item=*");
    assert.equal(
      await page.getByLabel("Quantity", { exact: true }).inputValue(),
      "150",
    );
    if (dir)
      await page.screenshot({
        path: dir + "/02-opening-draft.png",
        fullPage: true,
      });
    await button("Review transaction").click();
    await button("Confirm & Save").waitFor();
    if (dir)
      await page.screenshot({
        path: dir + "/03-opening-review.png",
        fullPage: true,
      });
    await button("Confirm & Save").click();
    await page.waitForURL("**/items?item=*");
    await page
      .getByRole("status")
      .filter({ hasText: "Transaction saved" })
      .waitFor();
    await page.reload();
    await page
      .getByText(/150 Bag/)
      .first()
      .waitFor();
    await page.getByRole("link", { name: "Stock movement history" }).click();
    await page.getByText("Previous stock").waitFor();
    if (dir)
      await page.screenshot({
        path: dir + "/04-stock-history.png",
        fullPage: true,
      });
    for (const lang of ["en", "ta"]) {
      if (lang === "ta") {
        await page.goto(ui + "/settings/shop");
        await page.getByLabel("Language", { exact: true }).selectOption("ta");
        await page.locator('html[lang="ta"]').waitFor({ state: "attached" });
      }
      for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 880 });
        for (const route of [
          "/",
          "/items",
          "/parties",
          "/bills",
          "/more",
          "/transactions/new/sale",
        ]) {
          await page.goto(ui + route);
          await page.locator("main h1,main .home-sales").first().waitFor();
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            lang + " " + width + " " + route,
          );
        }
        await page.goto(ui + "/more");
        await page.getByText("V022 Synthetic Hardware").waitFor();
        if (dir)
          await page.screenshot({
            path: dir + "/more-" + lang + "-" + width + ".png",
            fullPage: true,
          });
      }
    }
    console.log(
      "PASS browser: sign-in, direct sale, opening stock review and post, refresh and bilingual responsive matrix",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
