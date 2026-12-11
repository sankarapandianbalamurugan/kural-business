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
      Prefer: "return=representation",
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
  const shop = await call(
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
    page.on("dialog", (d) => {
      if (d.type() === "beforeunload") void d.accept();
    });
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
    async function addItem(name, opening = "") {
      await button("Add New Item").or(button("+ Add New Item")).first().click();
      await page.getByLabel("Item name", { exact: true }).fill(name);
      await page.getByLabel("Unit", { exact: true }).fill("Bag");
      await page.getByLabel("Sale price", { exact: true }).fill("45");
      await page.getByLabel("Purchase price", { exact: true }).fill("35");
      await page.getByLabel("Opening stock (optional)").fill(opening);
      await button("Save").click();
    }
    await addItem("Catalogue only");
    await page.waitForURL(ui + "/items");
    await page.getByRole("status").filter({ hasText: "Item saved" }).waitFor();
    await addItem("Abandoned opening", "35");
    await page.waitForURL("**/transactions/new/opening_stock?item=*");
    const abandoned = new URL(page.url()).searchParams.get("item");
    await button("Review transaction").click();
    await button("Confirm & Save").waitFor();
    await page.goto(ui + "/items");
    assert.deepEqual(
      await call(
        "/rest/v1/financial_stock_movements?item_id=eq." + abandoned,
        undefined,
        token,
      ),
      [],
    );

    const secondary = [
      ["/recycle-bin", "Recycle Bin is empty", "மீட்புப் பெட்டி காலியாக உள்ளது"],
      [
        "/finance/inventory?item=" + abandoned,
        "No stock movements yet",
        "சரக்கு நகர்வுகள் இல்லை",
      ],
      ["/finance/ledger", "No transactions yet", "பரிவர்த்தனைகள் இல்லை"],
      [
        "/finance/ledger?side=supplier",
        "No transactions yet",
        "பரிவர்த்தனைகள் இல்லை",
      ],
      [
        "/finance/report-details?report=expense",
        "No matching records",
        "பொருந்தும் பதிவுகள் இல்லை",
      ],
    ];
    async function emptyStates(locale) {
      for (const [path, en, ta] of secondary) {
        await page.goto(ui + path);
        await heading(locale === "en" ? en : ta).waitFor();
      }
    }
    await emptyStates("en");
    await page.goto(ui + "/items");
    await addItem("Cement QA", "150");
    await page.waitForURL("**/transactions/new/opening_stock?item=*");
    const cement = new URL(page.url()).searchParams.get("item");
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
    const submit = "**/rest/v1/rpc/submit_staged_financial_transaction";
    let interrupted = 0;
    await page.route(submit, async (route) => {
      interrupted++;
      await route.abort();
    });
    await button("Confirm & Save").evaluate((element) => {
      element.click();
      element.click();
    });
    await heading("Pending submission").waitFor();
    assert.equal(interrupted, 1);
    assert.deepEqual(
      await call(
        "/rest/v1/financial_stock_movements?item_id=eq." + cement,
        undefined,
        token,
      ),
      [],
    );
    await page.unroute(submit);
    await page.reload();
    await heading("Pending submission").waitFor();
    await button("Retry same submission").click();
    await page.waitForURL("**/items?item=*");
    await page
      .getByRole("status")
      .filter({ hasText: "Transaction saved" })
      .waitFor();
    assert.equal(
      (
        await call(
          "/rest/v1/financial_stock_movements?item_id=eq." + cement,
          undefined,
          token,
        )
      ).length,
      1,
    );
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
        await emptyStates("ta");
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
    await page.goto(ui + "/settings/shop");
    await page.getByLabel("மொழி", { exact: true }).selectOption("en");
    await page.locator('html[lang="en"]').waitFor({ state: "attached" });
    const [customer] = await call(
      "/rest/v1/parties",
      { business_id: shop, kind: "customer", name: "Balance Customer" },
      token,
    );
    const [supplier] = await call(
      "/rest/v1/parties",
      { business_id: shop, kind: "supplier", name: "Balance Supplier" },
      token,
    );
    async function emptyPartyHistory(text) {
      for (const party of [customer, supplier]) {
        await page.goto(ui + "/parties?party=" + party.id);
        await heading(text).waitFor();
      }
    }
    await emptyPartyHistory("No transactions yet");
    await page.goto(ui + "/settings/shop");
    await page.getByLabel("Language", { exact: true }).selectOption("ta");
    await page.locator('html[lang="ta"]').waitFor({ state: "attached" });
    await emptyPartyHistory("பரிவர்த்தனைகள் இல்லை");
    await page.goto(ui + "/settings/shop");
    await page.getByLabel("மொழி", { exact: true }).selectOption("en");
    await page.locator('html[lang="en"]').waitFor({ state: "attached" });
    const rpc = (name, body) =>
      call("/rest/v1/rpc/" + name, { p_business: shop, ...body }, token);
    const business_date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    async function post(fields) {
      const p_payload = { business_date, payment_method: "cash", ...fields };
      const p_request = randomUUID();
      const preview = await rpc("preview_financial_transaction", { p_payload });
      const slot = await rpc("financial_submission_status", {});
      const staged = await rpc("stage_financial_submission", {
        p_payload,
        p_request,
        p_confirmation: preview.confirmation,
        p_generation: slot.generation,
      });
      assert.equal(staged.request, p_request);
      const result = await rpc("submit_staged_financial_transaction", {
        p_request,
      });
      assert.equal(result.state, "posted");
      await rpc("acknowledge_financial_submission", { p_request });
      return result.result.id;
    }
    const sale = await post({
      kind: "sale",
      party_id: customer.id,
      amount_paise: 1000000,
      paid_paise: 400000,
    });
    const purchase = await post({
      kind: "purchase",
      party_id: supplier.id,
      paid_paise: 400000,
      lines: [
        { item_id: cement, quantity_thousandths: 1000, unit_paise: 1200000 },
      ],
    });
    await post({
      kind: "collection",
      party_id: customer.id,
      amount_paise: 300000,
      allocations: [{ bill_id: sale, amount_paise: 300000 }],
    });
    await post({
      kind: "payment",
      party_id: supplier.id,
      amount_paise: 200000,
      allocations: [{ bill_id: purchase, amount_paise: 200000 }],
    });
    for (const [path, values] of [
      ["/", ["3,000.00", "6,000.00"]],
      ["/bills", ["3,000.00", "6,000.00"]],
      ["/bills/" + sale, ["3,000.00"]],
      ["/bills/" + purchase, ["6,000.00"]],
      ["/parties?party=" + customer.id, ["3,000.00"]],
      ["/parties?party=" + supplier.id, ["6,000.00"]],
      ["/finance/ledger?party=" + customer.id, ["3,000.00"]],
      ["/finance/ledger?side=supplier&party=" + supplier.id, ["6,000.00"]],
      ["/finance/summary", ["3,000.00", "6,000.00"]],
      ["/finance/report-details?report=receivable", ["3,000.00"]],
      ["/finance/report-details?report=payable", ["6,000.00"]],
    ]) {
      await page.goto(ui + path);
      for (const value of values) {
        await page
          .getByText("₹" + value, { exact: true })
          .first()
          .waitFor();
      }
    }
    console.log(
      "PASS browser: sign-in, direct sale, opening stock review and post, refresh, bilingual empty and responsive screens, and balance display reconciliation",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
