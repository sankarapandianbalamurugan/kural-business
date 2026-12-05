const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright-core");
const base = new URL(process.env.KURAL_TEST_WEB_URL);
assert.equal(base.protocol, "http:");
assert.equal(base.hostname, "127.0.0.1");
const code = readFileSync(process.env.KURAL_TEST_OTP_FILE, "utf8").trim();
assert.match(code, /^\d{6}$/);
const phone = process.env.KURAL_TEST_OTP_PHONE || "9000000013";
assert.match(phone, /^900000001[345]$/);

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.KURAL_TEST_CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--disable-dev-shm-usage", "--no-zygote", "--single-process"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(12000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    const input = (name) => page.getByLabel(name, { exact: true });
    const link = (name) => page.getByRole("link", { name, exact: true });
    const shopA = "Signup QA " + randomUUID().slice(0, 6);
    const shopB = shopA + " Second";
    let lastOtp = 0;
    async function login() {
      const wait = lastOtp + 61_000 - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      await page.goto(new URL("/login", base).href);
      await input("Mobile number").fill(phone);
      await button("Get OTP").click();
      await heading("Verify mobile number").waitFor();
      lastOtp = Date.now();
      await input("Six-digit code").fill(code);
      await button("Verify OTP").click();
    }
    async function create(name) {
      await input("Shop name").fill(name);
      await input("Owner name").fill("Synthetic QA owner");
      await input("Business category").selectOption("hardware");
      await button("Create business").click();
      await link(name).waitFor();
    }
    // A protected route sends an anonymous browser through the language/auth flow.
    await page.goto(new URL("/settings/shop", base).href);
    await button("English").click();
    await login();
    await heading("Set up your business")
      .or(heading("Select business"))
      .or(page.locator("a.active-shop"))
      .first()
      .waitFor();
    if (!(await heading("Set up your business").count())) {
      if (await page.locator("a.active-shop").count())
        await page.locator("a.active-shop").click();
      await link("Create business").click();
    }
    await heading("Set up your business").waitFor();
    await create(shopA);
    await page.reload();
    await link(shopA).waitFor();
    await link("Parties").click();
    await button("+ Add Customer").click();
    await page.locator("input[name=name]").fill("New QA customer");
    await button("Save").click();
    await page.getByText("New QA customer", { exact: true }).waitFor();
    await button("Suppliers (0)").click();
    await button("+ Add Supplier").click();
    await page.locator("input[name=name]").fill("New QA supplier");
    await button("Save").click();
    await page.getByText("New QA supplier", { exact: true }).waitFor();
    await link("Items").click();
    await button("+ Add New Item").click();
    await input("Item name").fill("New QA cement");
    await input("Unit").fill("Bag");
    await page.locator("input[name=salePrice]").fill("450");
    await page.locator("input[name=purchasePrice]").fill("350");
    await button("Save").click();
    await page.getByText("New QA cement", { exact: true }).waitFor();
    await link("Home").click();
    await link(shopA).click();
    await link("Create business").click();
    await create(shopB);
    await link("Items").click();
    assert.equal(
      await page.getByText("New QA cement", { exact: true }).count(),
      0,
    );
    await link("Home").click();
    await link(shopB).click();
    await button(shopA).click();
    await link("Items").click();
    await page.getByText("New QA cement", { exact: true }).waitFor();
    await page.goto(new URL("/logout", base).href);
    await button("Log out").click();
    await page.waitForFunction(
      () => !localStorage.getItem("kural-production:auth"),
    );
    await login();
    // Login can retain or forget the active selection, depending on logout policy.
    await button(shopA).or(link(shopA)).waitFor();
    if (await button(shopA).count()) await button(shopA).click();
    await link("Items").click();
    await page.getByText("New QA cement", { exact: true }).waitFor();
    console.log(
      "PASS: protected route, OTP registration, onboarding, browser catalog creation, refresh, two shops, logout and re-login persistence",
    );
  } catch (error) {
    console.error(
      (
        await browser.contexts()[0]?.pages()[0]?.locator("body").innerText()
      ).replace(/\d{6,}/g, "[digits]"),
    );
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
