const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright-core");
const {
  KURAL_TEST_EMAIL: email,
  KURAL_TEST_PASSWORD: password,
  KURAL_TEST_SECOND_EMAIL: secondEmail,
  KURAL_TEST_SECOND_PASSWORD: secondPassword,
  KURAL_TEST_SUPABASE_KEY: apiKey,
  KURAL_TEST_SUPABASE_URL: backend,
  KURAL_TEST_WEB_URL: frontend,
  KURAL_TEST_CHROMIUM_PATH: executablePath,
  KURAL_TEST_SCREENSHOT_DIR: screenshots,
  KURAL_TEST_SCREENSHOT_PREFIX: screenshotPrefix = "",
} = process.env;
function loopback(address) {
  const url = new URL(address);
  assert.ok(url.protocol === "http:" && url.hostname === "127.0.0.1");
  return url.origin;
}
const api = loopback(backend);
const ui = loopback(frontend);
assert.ok(apiKey && password && secondPassword && email !== secondEmail);
assert.ok(
  [email, secondEmail].every((address) => address?.endsWith("@example.test")),
);
if (screenshots) mkdirSync(screenshots, { recursive: true });
let token,
  stage = "fixtures";
async function call(
  path,
  body,
  method = body ? "POST" : "GET",
  expected = 200,
) {
  const r = await fetch(api + path, {
    method,
    headers: {
      apikey: apiKey,
      authorization: "Bearer " + token,
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  assert.ok(
    [expected].flat().includes(r.status),
    JSON.stringify({
      path,
      status: r.status,
      code: data?.code,
      message: data?.message,
    }),
  );
  return data;
}
const rpc = (name, body, expected = 200) =>
  call("/rest/v1/rpc/" + name, body, "POST", expected);
(async () => {
  token = (
    await call("/auth/v1/token?grant_type=password", { email, password })
  ).access_token;
  const name = "QA Shop " + randomUUID().slice(0, 5);
  const create = (shop) =>
    rpc("create_business", {
      p_shop_name: shop,
      p_owner_name: "Test Owner",
      p_category: "retail",
      p_request_id: randomUUID(),
    });
  const shop = await create(name),
    secondName = name + " II",
    second = await create(secondName);
  const insert = async (table, v) =>
    (
      await call("/rest/v1/" + table, { business_id: shop, ...v }, "POST", 201)
    )[0].id;
  const c = await insert("parties", {
    kind: "customer",
    name: "Test Customer",
    phone: "+919000000013",
  });
  const s = await insert("parties", {
    kind: "supplier",
    name: "Test Supplier",
  });
  const item = await insert("items", {
    name: "Rice Bag",
    unit: "Bag",
    sale_paise: 20000,
    purchase_paise: 10000,
  });
  const item2 = await insert("items", {
    name: "Oil Bottle",
    unit: "Bottle",
    sale_paise: 12000,
    purchase_paise: 8000,
  });
  async function direct(payload) {
    const p = { p_business: shop, p_payload: payload };
    const q = await rpc("preview_financial_transaction", p);
    const slot = await rpc("financial_submission_status", { p_business: shop });
    assert.equal(slot.state, "none");
    const request = randomUUID();
    const staged = await rpc("stage_financial_submission", {
      ...p,
      p_request: request,
      p_confirmation: q.confirmation,
      p_generation: slot.generation,
    });
    assert.equal(staged.request, request);
    const outcome = await rpc("submit_staged_financial_transaction", {
      p_business: shop,
      p_request: request,
    });
    assert.equal(outcome.state, "posted");
    await rpc("acknowledge_financial_submission", {
      p_business: shop,
      p_request: request,
    });
    return outcome.result;
  }
  const launch = () =>
    chromium.launch({
      executablePath,
      args: [
        "--disable-dev-shm-usage",
        "--no-proxy-server",
        "--no-zygote",
        "--single-process",
      ],
    });
  let b = await launch();
  let page;
  try {
    page = await (
      await b.newContext({ viewport: { width: 390, height: 844 } })
    ).newPage();
    page.setDefaultTimeout(8000);
    page.on("dialog", (dialog) => {
      if (dialog.type() === "beforeunload") void dialog.accept();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const heading = (name) => page.getByRole("heading", { name, exact: true });
    const input = (name) => page.getByLabel(name, { exact: true });
    async function snap(name) {
      const original = page.viewportSize();
      try {
        for (const [device, width, height] of [
          ["phone", 390, 844],
          ["tablet", 768, 1024],
          ["desktop", 1280, 900],
        ]) {
          await page.setViewportSize({ width, height });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            `${name} overflows at ${width}px`,
          );
          if (screenshots && name.startsWith(screenshotPrefix)) {
            const directory = screenshots + "/" + device;
            mkdirSync(directory, { recursive: true });
            await page.screenshot({
              path:
                directory +
                "/" +
                name.replace(/-(mobile|desktop)$/, "") +
                ".png",
              fullPage: true,
              animations: "disabled",
            });
          }
        }
      } finally {
        await page.setViewportSize(original);
      }
    }
    async function signIn() {
      await page.goto(ui);
      await button("English").or(heading("Email login")).first().waitFor();
      if ((await heading("Email login").count()) === 0)
        await button("English").click();
      await heading("Email login").waitFor();
      await page.getByLabel(/^Email/).fill(email);
      await page.getByLabel(/^Password/).fill(password);
      await button("Sign in").click();
      await button(name).click();
      await page.getByRole("link", { name, exact: true }).waitFor();
    }
    stage = "real login";
    await signIn();
    stage = "shop settings and account";
    await page.goto(ui + "/more");
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.waitForURL(ui + "/settings/shop");
    const renamed = name + " Renamed";
    await input("Shop name").fill(renamed);
    await button("Save").click();
    await page.getByText("Shop settings saved.", { exact: true }).waitFor();
    assert.equal(
      (await call("/rest/v1/businesses?select=shop_name&id=eq." + shop))[0]
        .shop_name,
      renamed,
    );
    await page.goto(ui);
    await page.getByRole("link", { name: renamed, exact: true }).waitFor();
    await page.goto(ui + "/more");
    await page.getByText(renamed, { exact: true }).waitFor();
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    assert.equal(await input("Shop name").inputValue(), renamed);
    await input("Shop name").fill(name);
    await button("Save").click();
    await page.getByText("Shop settings saved.", { exact: true }).waitFor();
    await input("Language").or(input("மொழி")).first().selectOption("en");
    await page.locator('html[lang="en"]').waitFor({ state: "attached" });
    await input("Invoice number prefix").fill("DEMO");
    await input("Print paper").selectOption("A4");
    await button("Save").click();
    await page.getByText("Shop settings saved.", { exact: true }).waitFor();
    await page.reload();
    await input("Invoice number prefix").waitFor();
    assert.equal(await input("Invoice number prefix").inputValue(), "DEMO");
    await page.goto(ui + "/account");
    await input("Display name").fill("QA Owner");
    await button("Save profile").click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    stage = "inline catalog creation and unsaved browser Back";
    await page.goto(ui);
    await page.getByRole("link", { name: "Add purchase", exact: true }).click();
    const newItem = "Inline QA " + randomUUID().slice(0, 8);
    await page
      .getByRole("combobox", { name: "Item", exact: true })
      .fill(newItem);
    await button("Create new item").click();
    const itemDialog = page.getByRole("dialog", { name: "Add New Item" });
    await itemDialog.getByLabel("Unit", { exact: true }).fill("Bag");
    await itemDialog.locator('[name="salePrice"]').fill("25");
    await itemDialog.locator('[name="purchasePrice"]').fill("20");
    await snap("v0203-inline-item");
    await itemDialog
      .getByRole("button", { name: "Save item and use it" })
      .click();
    await itemDialog.waitFor({ state: "hidden" });
    assert.match(
      await page
        .getByRole("combobox", { name: "Item", exact: true })
        .inputValue(),
      /Inline QA/,
    );
    await input("Quantity").fill("3");
    const browserBack = page.waitForEvent("dialog", {
      predicate: (dialog) => dialog.type() === "confirm",
    });
    await page.evaluate(() => history.back());
    const warning = await browserBack;
    assert.match(warning.message(), /Unsaved changes/);
    await warning.dismiss();
    assert.equal(await input("Quantity").inputValue(), "3");
    const catalogRows = await call(
      "/rest/v1/items?select=id&business_id=eq." + shop + "&name=eq." + newItem,
    );
    assert.equal(catalogRows.length, 1);
    const newStockRows = await call(
      "/rest/v1/financial_inventory_balances?business_id=eq." +
        shop +
        "&item_id=eq." +
        catalogRows[0].id,
    );
    assert.ok(
      newStockRows.length === 0 ||
        Number(newStockRows[0].quantity_thousandths) === 0,
    );
    stage = "quick actions and financial workflow";
    for (const path of ["", "parties", "bills"]) {
      await page.goto(ui + "/" + path);
      await button("Add New Sale").click();
      await page.waitForURL(ui + "/transactions/new/sale");
      assert.equal(await page.getByRole("dialog").count(), 0);
    }
    await snap("01-quick-actions-mobile");
    const activityEndpoint = /\/rest\/v1\/financial_activity\?/;
    let releaseActivity;
    const holdActivity = new Promise((resolve) => {
      releaseActivity = resolve;
    });
    await page.route(activityEndpoint, async (route) => {
      await holdActivity;
      await route.continue();
    });
    await page.goto(ui + "/bills");
    await page
      .getByRole("status")
      .getByText(/Loading/)
      .waitFor();
    await snap("29-loading-bills-mobile");
    releaseActivity();
    await heading("No bills yet").waitFor();
    await snap("30-empty-bills-mobile");
    await page.unroute(activityEndpoint);
    await page.route(activityEndpoint, (route) => route.abort());
    await page.reload();
    await page.getByText("Could not load records.").waitFor();
    await snap("31-bills-error-mobile");
    await page.unroute(activityEndpoint);
    await button("Try again").click();
    await heading("No bills yet").waitFor();
    const entry = async (kind) => {
      stage = kind;
      await page.goto(ui + "/transactions/new/" + kind);
    };
    const review = async () => {
      await page
        .getByRole("button", {
          name: /^(Review transaction|Review Sale|Review Purchase)$/,
        })
        .click();
      await heading("Review Transaction").waitFor();
    };
    const saved = () =>
      page.getByRole("status").filter({ hasText: "Transaction saved" });
    const confirm = async (destination = "/bills") => {
      await button("Confirm & Save").click();
      await page.waitForURL(ui + destination);
      await saved().waitFor();
    };
    const receipt = async () => {
      await button("Confirm & Save").click();
      await heading("Transaction posted").waitFor();
    };
    const openSavedBill = () =>
      saved().getByRole("link", { name: /^KB-/ }).click();
    const post = confirm;
    const date = (d) => input("Business date").fill("2026-01-" + d);
    async function choose(field, id) {
      await field.click();
      await page.locator(`[role="option"][data-choice-id="${id}"]`).click();
    }
    const party = (role, id) => choose(input(role), id);
    const line = (n, id) =>
      choose(
        page.getByRole("combobox", { name: "Item", exact: true }).nth(n - 1),
        id,
      );
    async function language(language) {
      const previous = page.url();
      await page.goto(ui + "/settings/shop");
      await input("Language").or(input("மொழி")).first().selectOption(language);
      await page
        .locator(`html[lang="${language}"]`)
        .waitFor({ state: "attached" });
      await page.goto(previous);
    }
    await entry("opening_stock");
    await input("Item").selectOption(item);
    await input("Quantity").fill("10");
    await date("10");
    await snap("16-opening-stock-mobile");
    await review();
    await post("/items?item=" + item);
    stage = "opening stock CSV retry";
    await page.goto(ui + "/items/opening-stock-import");
    await page.locator("input[type=file]:enabled").waitFor();
    const openingCsv = Buffer.from(
      "name,businessDate,quantity,unitCost\nOil Bottle,2026-01-10,2.125,80",
    );
    await input("Opening stock CSV").setInputFiles({
      name: "opening.csv",
      mimeType: "text/csv",
      buffer: openingCsv,
    });
    await button("Review this row").click();
    assert.equal(await input("Quantity").inputValue(), "2.125");
    await review();
    await confirm("/items/opening-stock-import");
    await page
      .getByText("Stock activity already exists.", { exact: true })
      .waitFor();
    await page.locator("input[type=file]:enabled").waitFor();
    await input("Opening stock CSV").setInputFiles({
      name: "retry.csv",
      mimeType: "text/csv",
      buffer: openingCsv,
    });
    await page
      .getByText("Stock activity already exists.", { exact: true })
      .waitFor();
    assert.equal(
      (await call("/rest/v1/financial_stock_movements?item_id=eq." + item2))
        .length,
      1,
    );
    for (const [kind, role, id] of [
      ["opening-customer", "Customer", c],
      ["opening-supplier", "Supplier", s],
    ]) {
      await entry(kind);
      await party(role, id);
      await date("11");
      await input("Opening balance (₹)").fill("500");
      await snap(kind + "-mobile");
      await review();
      await post();
    }
    await entry("purchase");
    await party("Supplier", s);
    await date("12");
    await line(1, item);
    await button("+ Add Item").click();
    await line(2, item2);
    await snap("02-purchase-mobile");
    await review();
    await post();
    await entry("sale");
    await party("Customer", c);
    await date("13");
    await line(1, item);
    await input("Fully paid").check();
    await snap("03-item-sale-mobile");
    const reviewedQuantity = await input("Quantity").inputValue();
    await review();
    await snap("04-review-mobile");
    assert.equal(await page.locator(".dock").isVisible(), false);
    assert.equal(await page.locator(".floating-action").isVisible(), false);
    await page
      .locator(".section-header")
      .getByRole("button", { name: "Edit" })
      .click();
    assert.equal(await input("Quantity").inputValue(), reviewedQuantity);
    await review();
    const discardDialog = page.waitForEvent("dialog", {
      predicate: (dialog) => dialog.type() === "confirm",
    });
    await Promise.all([
      page.getByRole("button", { name: "Cancel", exact: true }).click(),
      discardDialog.then(async (dialog) => {
        assert.match(dialog.message(), /Unsaved changes/);
        await dialog.dismiss();
      }),
    ]);
    await heading("Review Transaction").waitFor();
    await confirm();
    await snap("05-success-mobile");
    stage = "invoice issuance, Tamil PDF and print";
    await openSavedBill();
    const salePath = page.url();
    await page
      .getByRole("link", { name: "Sales invoice", exact: true })
      .click();
    await button("Issue invoice").click();
    await page.getByText(/Invoice DEMO\//).waitFor();
    await page.getByText("Total: ₹200.00", { exact: true }).waitFor();
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.printed = "true";
      };
    });
    await button("Print preview").click();
    await page
      .locator("html[data-printed=true]")
      .waitFor({ state: "attached" });
    await language("ta");
    const [pdf] = await Promise.all([
      page.waitForEvent("download"),
      button("PDF பதிவிறக்கம்").click(),
    ]);
    const bytes = require("node:fs").readFileSync(await pdf.path());
    assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    assert.ok(bytes.length > 1000);
    await language("en");
    await page.goto(salePath);
    for (const [d, value] of [
      ["14", "0"],
      ["15", "25"],
    ]) {
      await entry("sale");
      await party("Customer", c);
      await date(d);
      await button("Amount only").click();
      await input("Amount (₹)").fill("100");
      await input("Paid amount (₹)").fill(value);
      await snap("amount-sale-mobile");
      await review();
      if (value === "0") {
        stage = "payment reminder with live outstanding";
        await confirm();
        await openSavedBill();
        await page
          .getByRole("link", { name: "Sales invoice", exact: true })
          .click();
        await button("Issue invoice").click();
        await page.evaluate(() => {
          window.confirm = () => true;
          window.open = () => ({
            opener: null,
            close() {},
            location: {
              replace(url) {
                document.documentElement.dataset.shareUrl = url;
              },
            },
          });
        });
        await button("Payment reminder").click();
        await page
          .locator("html[data-share-url]")
          .waitFor({ state: "attached" });
        const link = new URL(
          await page.locator("html").getAttribute("data-share-url"),
        );
        assert.equal(link.hostname, "wa.me");
        assert.match(link.searchParams.get("text"), /₹100\.00/);
        await page.goto(ui + "/parties?party=" + c);
        const reminder = page.getByRole("link", {
          name: "Send Reminder",
          exact: true,
        });
        await reminder.waitFor();
        const customerReminder = new URL(await reminder.getAttribute("href"));
        assert.equal(customerReminder.hostname, "wa.me");
        assert.match(customerReminder.searchParams.get("text"), /₹600\.00/);
        assert.equal(await page.locator(".dock").isVisible(), false);
        await page.goBack();
      } else await post();
    }
    await entry("sale");
    await party("Customer", c);
    await date("15");
    await line(1, item);
    await input("Quantity").fill("999");
    await page
      .getByRole("button", {
        name: /^(Review transaction|Review Sale|Review Purchase)$/,
      })
      .click();
    await page.getByText(/Reduce the quantity or check the date/).waitFor();
    await snap("32-insufficient-stock-mobile");
    await direct({
      kind: "purchase",
      business_date: "2026-01-25",
      party_id: s,
      paid_paise: 0,
      lines: [{ item_id: item, quantity_thousandths: 3000, unit_paise: 10000 }],
    });
    await entry("sale");
    await party("Customer", c);
    await date("11");
    await line(1, item);
    await review();
    await page
      .getByText(/Stock on transaction date before → after: 10 → 9/)
      .waitFor();
    await page.getByText(/Current stock before → after: 13 → 12/).waitFor();
    await snap("17-backdated-review-mobile");
    await page.goto(ui + "/parties?party=" + c);
    await page
      .getByRole("link", { name: "Payment Received", exact: true })
      .click();
    await date("16");
    await input("Amount (₹)").fill("25");
    await snap("06-collection-mobile");
    await review();
    await post("/parties?party=" + c);
    await page.goto(ui + "/parties?party=" + s);
    await page
      .getByRole("link", { name: "Supplier Payment", exact: true })
      .click();
    await date("17");
    await input("Amount (₹)").fill("50");
    await input("Payment allocation").selectOption("manual");
    await page
      .getByLabel(/^Allocate/)
      .first()
      .fill("50");
    await snap("07-supplier-payment-mobile");
    await review();
    await post("/parties?party=" + s);
    await entry("collection");
    await party("Customer", c);
    await date("18");
    await input("Amount (₹)").fill("1000");
    await review();
    await button("Review excess as an advance").click();
    await button("Confirm & Save").waitFor();
    await snap("08-advance-review-mobile");
    await post();
    await direct({
      kind: "sale",
      business_date: "2026-01-19",
      party_id: c,
      amount_paise: 3000,
      paid_paise: 0,
    });
    await entry("apply_advance");
    await party("Party", c);
    await date("20");
    await input("Amount (₹)").fill("20");
    await input("Advance receipt").selectOption({ index: 1 });
    await snap("09-use-advance-mobile");
    await review();
    await page.getByText(/does not move money again/).waitFor();
    await post();
    await entry("collection");
    await party("Customer", c);
    await date("21");
    await input("Amount (₹)").fill("8");
    await review();
    await direct({
      kind: "collection",
      business_date: "2026-01-21",
      party_id: c,
      amount_paise: 800,
      payment_method: "cash",
    });
    await button("Confirm & Save").click();
    await page.getByText(/Details changed/).waitFor();
    await page
      .getByRole("button", {
        name: /^(Review transaction|Review Sale|Review Purchase)$/,
      })
      .click();
    await button("Review excess as an advance").click();
    await button("Confirm & Save").waitFor();
    stage = "concurrent tabs, lost response and reopened browser";
    const submissions = [];
    const staged = [];
    await page.route(
      "**/rest/v1/rpc/stage_financial_submission",
      async (route) => {
        staged.push(route.request().postDataJSON());
        await route.continue();
      },
    );
    const submitEndpoint = "**/rest/v1/rpc/submit_staged_financial_transaction";
    await page.route(submitEndpoint, async (route) => {
      submissions.push(route.request().postDataJSON());
      await route.abort();
    });
    await button("Confirm & Save").evaluate((el) => {
      el.click();
      el.click();
    });
    await heading("Pending submission").waitFor();
    await snap("18-recovery-mobile");
    assert.equal(staged.length, 1);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].p_request, staged[0].p_request);
    const tab = await page.context().newPage();
    await tab.goto(ui + "/transactions/new/sale");
    await tab.getByRole("heading", { name: "Pending submission" }).waitFor();
    let lostResponse;
    const serverResponded = new Promise((resolve) => {
      lostResponse = resolve;
    });
    await tab.route(submitEndpoint, async (route) => {
      submissions.push(route.request().postDataJSON());
      const res = await route.fetch();
      await route.abort();
      lostResponse(res.status());
    });
    await tab.getByRole("button", { name: "Retry same submission" }).click();
    assert.equal(await serverResponded, 200);
    const posted = await rpc("financial_submission_status", {
      p_business: shop,
    });
    assert.equal(posted.state, "posted");
    assert.deepEqual(submissions[0], submissions[1]);
    await tab.close();
    await page.goto(ui + "/logout");
    await button("Log out").click();
    await heading("Email login").waitFor();
    await b.close();
    b = await launch();
    page = await (
      await b.newContext({ viewport: { width: 390, height: 844 } })
    ).newPage();
    page.setDefaultTimeout(8000);
    page.on("dialog", (dialog) => {
      if (dialog.type() === "beforeunload") void dialog.accept();
    });
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new DOMException("Storage denied", "SecurityError");
        },
      }),
    );
    await signIn();
    await page.goto(ui + "/transactions/new/collection");
    await heading("Transaction posted").waitFor();
    assert.equal(
      (await call("/rest/v1/financial_activity?id=eq." + posted.result.id))
        .length,
      1,
    );
    await page.getByRole("link", { name: "View bill" }).click();
    await heading("Bill details").waitFor();
    await page.getByText(/Test Customer/).waitFor();
    await snap("10-bill-details-mobile");
    const details = page.url();
    stage = "expense, reversal and reports";
    await entry("expense");
    await heading("Transaction posted").waitFor();
    await button("Continue").click();
    await entry("expense");
    await input("Amount (₹)").fill("80");
    await input("Expense category").selectOption("rent");
    await date("22");
    await snap("19-expense-mobile");
    await review();
    await confirm();
    await openSavedBill();
    await page.getByText("Expense category: Rent").waitFor();
    const expenseUrl = page.url();
    await page.goto(ui + "/bills?type=expense");
    await heading("Expense history").waitFor();
    await page
      .getByRole("link", { name: "Expense", exact: true })
      .first()
      .waitFor();
    await snap("20-expense-history-mobile");
    await page.goto(expenseUrl);
    stage =
      "bill options: draft duplication, edit explanation and deletion by reversal";
    const activityQuery = "/rest/v1/financial_activity?business_id=eq." + shop;
    const countBeforeCopy = (await call(activityQuery)).length;
    await button("Transaction options").click();
    await page.getByRole("link", { name: "Duplicate", exact: true }).click();
    assert.equal(await input("Amount (₹)").inputValue(), "80");
    assert.equal(await input("Expense category").inputValue(), "rent");
    assert.equal((await call(activityQuery)).length, countBeforeCopy);
    await page.goto(expenseUrl);
    await button("Transaction options").click();
    await button("Edit").click();
    await page.getByText(/Prepare a replacement draft first/).waitFor();
    await page.keyboard.press("Escape");
    await button("Transaction options").click();
    await button("Delete").click();
    await page
      .getByRole("dialog")
      .getByRole("link", { name: "Reverse transaction" })
      .click();
    await input("Reason for reversal").fill("Duplicate test receipt");
    await date("23");
    await snap("21-reversal-mobile");
    await review();
    await page.getByText("Notes: Duplicate test receipt").waitFor();
    await snap("22-reversal-review-mobile");
    await post();
    await page.goto(expenseUrl);
    await page.getByText("Reversed", { exact: true }).waitFor();
    await page.goto(ui + "/finance/summary");
    await page.getByText("Items in stock", { exact: true }).waitFor();
    await snap("23-summary-mobile");
    await page.goto(ui + "/finance/inventory?item=" + item);
    await heading("Stock movement history").waitFor();
    await page.getByText(/KB-.*Opening Stock/).waitFor();
    await snap("24-stock-history-mobile");
    await page.goto(ui + "/finance/ledger?party=" + c);
    await page.getByText(/KB-.*Opening Balance/).waitFor();
    await snap("25-customer-ledger-mobile");
    await page.goto(ui + "/finance/ledger?side=supplier&party=" + s);
    await page.getByText(/KB-.*Opening Balance/).waitFor();
    await snap("26-supplier-ledger-mobile");
    stage = "V0.16 dashboard and custom report";
    await page.goto(ui + "/finance/reports");
    await heading("Financial reports").waitFor();
    await input("Date range").selectOption("custom");
    await input("From date").fill("2026-01-22");
    await input("To date").fill("2026-01-23");
    await button("Export report CSV").waitFor();
    const statement = await rpc("financial_dashboard", {
      p_business: shop,
      p_from: "2026-01-22",
      p_to: "2026-01-23",
    });
    assert.equal(statement.currency, "INR");
    assert.equal(statement.periods.custom.expenses, "0");
    assert.equal(statement.periods.custom.inflow, "8000");
    assert.equal(statement.periods.custom.outflow, "8000");
    assert.equal(statement.periods.custom.reversals, 1);
    stage = "detailed report, CSV and cost coverage";
    await page.goto(ui + "/finance/report-details?report=expense");
    await heading("Detailed reports").waitFor();
    await input("Date range").selectOption("custom");
    await input("From date").fill("2026-01-22");
    await input("To date").fill("2026-01-23");
    await page.getByText(/KB-.*2026-01-22/).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      button("Export report CSV").click(),
    ]);
    assert.equal(download.suggestedFilename(), "kural-expense.csv");
    const csv = require("node:fs").readFileSync(await download.path(), "utf8");
    assert.match(csv, /2026-01-22/);
    assert.match(csv, /2026-01-23/);
    assert.doesNotMatch(csv, /[0-9a-f]{8}-[0-9a-f]{4}-/i);
    await page.goto(ui + "/finance/costing");
    await heading("Inventory valuation and gross profit").waitFor();
    await input("Date range").selectOption("custom");
    await input("From date").fill("2026-01-10");
    await input("To date").fill("2026-01-25");
    await page
      .getByText("Unavailable — incomplete costing", { exact: true })
      .first()
      .waitFor();
    await page.goto(ui + "/finance/report-details?report=alerts");
    await heading("Detailed reports").waitFor();
    const scope = "business_id=eq." + shop;
    const rows = await call("/rest/v1/financial_summary?" + scope);
    assert.equal(rows[0].expense_paise, "0");
    const history = await call(
      "/rest/v1/financial_stock_history?" +
        scope +
        "&item_id=eq." +
        item +
        "&order=business_date.desc,posting_number.desc",
    );
    const current = await call(
      "/rest/v1/financial_inventory_balances?" + scope + "&item_id=eq." + item,
    );
    assert.equal(history[0].balance_thousandths, 13000);
    assert.equal(
      current[0].quantity_thousandths,
      history[0].balance_thousandths,
    );
    for (const partyId of [c, s]) {
      const filter = scope + "&party_id=eq." + partyId;
      const ledger = await call(
        "/rest/v1/financial_ledger_history?" +
          filter +
          "&order=business_date.desc,posting_number.desc",
      );
      const balance = await call("/rest/v1/financial_party_balances?" + filter);
      assert.equal(ledger[0].due_paise, balance[0].due_paise);
      assert.equal(ledger[0].advance_paise, balance[0].advance_paise);
      assert.equal(
        String(ledger[0].due_paise),
        rows[0][partyId === c ? "receivable_paise" : "payable_paise"],
      );
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await snap("27-supplier-ledger-desktop");
    await page.goto(ui + "/finance/inventory?item=" + item);
    await heading("Stock movement history").waitFor();
    await snap("28-stock-history-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(details);
    stage = "bills filters, responsive and shop switching";
    await page.goto(ui + "/bills");
    await input("Search customer or supplier").fill("Test Supplier");
    await input("Transaction type").selectOption("purchase");
    await input("Date range").selectOption("custom");
    await input("From date").fill("2026-01-12");
    await input("To date").fill("2026-01-12");
    await page
      .getByRole("link", { name: "Test Supplier", exact: true })
      .first()
      .waitFor();
    await snap("11-bills-mobile");
    await page.setViewportSize({ width: 1280, height: 900 });
    await snap("12-bills-desktop");
    await page.goto(details);
    await heading("Bill details").waitFor();
    await snap("13-bill-details-desktop");
    await page.goto(ui + "/transactions/new/sale");
    await party("Customer", c);
    await line(1, item);
    await snap("14-sale-desktop");
    await language("ta");
    await heading("விற்பனை சேர்க்க").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await snap("15-sale-tamil-mobile");
    for (const width of [320, 360, 390, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Horizontal overflow at " + width,
      );
    }
    await language("en");
    stage = "guided correction and separate replacement after reload";
    await entry("expense");
    await input("Amount (₹)").fill("123");
    await review();
    await confirm();
    await openSavedBill();
    const originalBill = page.url();
    const originalId = originalBill.split("/").at(-1);
    await button("Transaction options").click();
    await button("Edit").click();
    await page.getByRole("link", { name: "Prepare replacement" }).click();
    assert.equal(await input("Amount (₹)").inputValue(), "123");
    const preparationUrl = page.url();
    await input("Amount (₹)").fill("124");
    await button("Save replacement draft and review reversal").click();
    await page.getByText(/Draft storage is unavailable/).waitFor();
    assert.equal(
      (await call("/rest/v1/financial_activity?id=eq." + originalId))[0]
        .reversed_by,
      null,
    );
    const blockedPage = page;
    page = await blockedPage.context().newPage();
    await blockedPage.close();
    await page.setViewportSize({ width: 390, height: 844 });
    page.setDefaultTimeout(8000);
    page.on("dialog", (dialog) => {
      if (dialog.type() === "beforeunload") void dialog.accept();
    });
    await page.goto(preparationUrl);
    await input("Amount (₹)").fill("124");
    await snap("v0203-replacement-draft");
    await button("Save replacement draft and review reversal").click();
    await input("Reason for reversal").fill("Correct the recorded amount");
    await review();
    await receipt();
    await page.reload();
    await heading("Transaction posted").waitFor();
    await button("Continue").click();
    assert.equal(await input("Amount (₹)").inputValue(), "124");
    await review();
    await snap("v0203-replacement-review");
    await receipt();
    const replacementLink = await page
      .getByRole("link", { name: "View bill" })
      .getAttribute("href");
    const [originalRow] = await call(
      "/rest/v1/financial_activity?id=eq." + originalId,
    );
    const [replacementRow] = await call(
      "/rest/v1/financial_activity?id=eq." + replacementLink.split("/").at(-1),
    );
    assert.equal(originalRow.status, "reversed");
    assert.equal(originalRow.total_paise, 12300);
    assert.equal(replacementRow.total_paise, 12400);
    await page.goto(originalBill);
    await button("Transaction options").click();
    await page.getByRole("link", { name: "View posted replacement" }).waitFor();
    await page.keyboard.press("Escape");
    await page.goto(ui);
    await page.getByRole("link", { name, exact: true }).click();
    await button(secondName).click();
    await page.goto(details);
    await page.getByText(/Could not load records/).waitFor();
    const lock = await call(
      "/rest/v1/parties?id=eq." + c,
      { name: "Blocked" },
      "PATCH",
      400,
    );
    assert.equal(lock.code, "23514");
    const unit = await call(
      "/rest/v1/items?id=eq." + item,
      { unit: "Box" },
      "PATCH",
      400,
    );
    assert.equal(unit.code, "23514");
    await call(
      "/rest/v1/financial_activity?business_id=eq." + second,
      undefined,
      "GET",
      200,
    ).then((rows) => assert.deepEqual(rows, []));
    token = (
      await call("/auth/v1/token?grant_type=password", {
        email: secondEmail,
        password: secondPassword,
      })
    ).access_token;
    await call("/rest/v1/financial_activity?business_id=eq." + shop).then(
      (rows) => assert.deepEqual(rows, []),
    );
    await rpc(
      "preview_financial_transaction",
      { p_business: shop, p_payload: staged[0].p_payload },
      [401, 403],
    );
    await rpc("stage_financial_submission", staged[0], [401, 403]);
    await rpc(
      "submit_staged_financial_transaction",
      submissions[0],
      [401, 403],
    );
    await rpc("financial_submission_status", { p_business: shop }, [401, 403]);
    assert.equal(await rpc("financial_dashboard", { p_business: shop }), null);

    for (const view of [
      "financial_summary",
      "financial_stock_history",
      "financial_ledger_history",
    ])
      assert.deepEqual(
        await call("/rest/v1/" + view + "?business_id=eq." + shop),
        [],
      );
    console.log(
      "PASS: financial workflows, stock history and backdated review, ledgers and summary reconciliation, expenses and reversals, stale review, concurrent tabs, lost response, logout and browser restart with storage blocked, responsive English and Tamil, and cross-shop isolation.",
    );
  } catch (e) {
    console.error("At " + stage + " " + e.message);
    if (page)
      console.error(
        (
          await page
            .locator("body")
            .innerText()
            .catch(() => "")
        ).slice(0, 1700),
      );
    process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error("At " + stage + " " + e.message);
  process.exitCode = 1;
});
