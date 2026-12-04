const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { randomUUID } = require("node:crypto");
const {
  KURAL_TEST_WEB_URL: ui,
  KURAL_TEST_SUPABASE_URL: api,
  KURAL_TEST_EMAIL: email,
  KURAL_TEST_PASSWORD: password,
  KURAL_TEST_SUPABASE_KEY: key,
  KURAL_TEST_CHROMIUM_PATH: executablePath,
} = process.env;
assert.match(ui, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(api, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.match(email, /@example\.test$/);
(async () => {
  const { voiceHandler } = await import("../functions/voice-draft/handler.ts");
  const login = await fetch(api + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const session = await login.json();
  const headers = {
    apikey: key,
    authorization: "Bearer " + session.access_token,
    "content-type": "application/json",
    prefer: "return=representation",
  };
  async function call(path, body, expected = 200) {
    const r = await fetch(api + path, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(r.status, expected);
    return r.status === 204 ? null : r.json();
  }
  const demo = "Voice QA " + randomUUID().slice(0, 5);
  const shop = await call("/rest/v1/rpc/create_business", {
    p_request_id: randomUUID(),
    p_shop_name: demo,
    p_owner_name: "Test owner",
    p_category: "hardware",
  });
  await call(
    "/rest/v1/parties",
    { business_id: shop, name: "Kaveri · காவிரி", kind: "customer" },
    201,
  );
  await call(
    "/rest/v1/rpc/voice_preferences",
    { p_business: shop, p_enabled: true, p_match: true, p_ask: true },
    204,
  );
  const parsed = {
    intent: "CREATE_SALE",
    businessDate: new Date().toISOString().slice(0, 10),
    party: "காவிரி",
    partyKind: "customer",
    name: null,
    unit: null,
    phone: null,
    amount: "125.50",
    paid: "0",
    sellPrice: null,
    buyPrice: null,
    notes: null,
    method: null,
    category: null,
    lines: [],
  };
  let audioSeen = false;
  const handler = voiceHandler({
    origin: ui,
    maximumBytes: 4_194_304,
    authenticate: async (token) => {
      const result = await fetch(api + "/auth/v1/user", {
        headers: { apikey: key, authorization: "Bearer " + token },
      });
      return result.ok ? (await result.json()).id : null;
    },
    reserve: async (business, actor) => {
      assert.equal(business, shop);
      assert.equal(actor, session.user.id);
      return parsed.businessDate;
    },
    provider: {
      transcribe: async (audio) => {
        audioSeen = audio.size > 16;
        return "காவிரி credit 125.50";
      },
      extract: async () => parsed,
    },
  });
  const browser = await chromium.launch({
    executablePath,
    args: [
      "--disable-dev-shm-usage",
      "--no-zygote",
      "--single-process",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
    ],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(12000);
    // The fixture is the provider boundary. No request leaves loopback.
    await page.route("**/functions/v1/voice-draft", async (route) => {
      const headers = route.request().headers();
      const request = new Request("http://localhost/voice-draft", {
        method: "POST",
        headers: { ...headers, origin: ui },
        body: route.request().postDataBuffer(),
      });
      const result = await handler(request);
      assert.equal(result.status, 200, await result.clone().text());
      await route.fulfill({
        status: result.status,
        headers: Object.fromEntries(result.headers),
        body: await result.text(),
      });
    });
    await page.goto(ui);
    await page.getByRole("button", { name: "English", exact: true }).click();
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: demo, exact: true }).click();
    await page.getByRole("button", { name: "Business actions" }).click();
    await page.getByRole("link", { name: "Voice entry", exact: true }).click();
    await page.getByRole("button", { name: "Start recording" }).click();
    await page
      .getByRole("button", { name: "Discard recording", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Start recording", exact: true })
      .waitFor();
    assert.equal(
      await page
        .locator("button:not([type=submit])")
        .filter({ hasText: "Prepare draft" })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Start recording", exact: true })
      .click();

    await page.getByRole("button", { name: /Stop recording · [1-9]s/ }).click();
    await page
      .locator("button:not([type=submit])")
      .filter({ hasText: "Prepare draft" })
      .click();
    await page.getByText(/Choose the customer or supplier/).waitFor();
    assert.ok(
      audioSeen,
      "real Chromium recorder produced a validated audio container",
    );
    const open = page.getByRole("button", { name: "Open draft form" });
    assert.ok(await open.isDisabled());
    await page
      .getByLabel(/Choose the customer or supplier/)
      .selectOption({ label: "Kaveri · காவிரி" });
    await open.click();
    await page.getByLabel("Amount (₹)", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Amount (₹)", { exact: true }).inputValue(),
      "125.50",
    );
    assert.equal(
      (await call("/rest/v1/financial_activity?business_id=eq." + shop)).length,
      0,
    );
    await page
      .getByRole("button", { name: "Review transaction", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Review transaction", exact: true })
      .waitFor();
    assert.equal(
      (await call("/rest/v1/financial_activity?business_id=eq." + shop)).length,
      0,
    );
    await page
      .getByRole("button", { name: "Confirm and post", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Transaction posted", exact: true })
      .waitFor();
    assert.equal(
      (await call("/rest/v1/financial_activity?business_id=eq." + shop)).length,
      1,
    );
    await page.goto(ui + "/voice");
    await page.evaluate(() =>
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: () =>
          Promise.reject(
            new DOMException("Synthetic denial", "NotAllowedError"),
          ),
      }),
    );
    await page.getByRole("button", { name: "Start recording" }).click();
    await page
      .getByRole("alert")
      .getByText(/Microphone access was denied/)
      .waitFor();
    await page.unroute("**/functions/v1/voice-draft");
    await page.route("**/functions/v1/voice-draft", (route) =>
      route.fulfill({
        status: 503,
        headers: { "Access-Control-Allow-Origin": ui },
        json: { error: "provider_not_configured" },
      }),
    );
    await page
      .getByLabel("Type the command or clarification")
      .fill("Synthetic shop expense");
    await page
      .getByRole("button", { name: "Prepare draft", exact: true })
      .click();
    await page.getByText(/Voice processing is unavailable/).waitFor();
    await page
      .getByRole("link", { name: "Manual entry", exact: true })
      .waitFor();
    assert.equal(
      (await call("/rest/v1/financial_activity?business_id=eq." + shop)).length,
      1,
    );
    console.log(
      "PASS: Chromium microphone and cancel, unavailable fallback, voice fixture, mandatory party selection, draft form, explicit confirmation and real isolated posting",
    );
  } catch (error) {
    console.error(
      await browser.contexts()[0]?.pages()[0]?.locator("body").innerText(),
    );
    throw error;
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
