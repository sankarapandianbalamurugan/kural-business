// Run with an isolated local Supabase test account and a loopback API URL.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const url = new URL(process.env.KURAL_TEST_SUPABASE_URL ?? "");
const apiKey = process.env.KURAL_TEST_SUPABASE_KEY;
const email = process.env.KURAL_TEST_EMAIL;
const password = process.env.KURAL_TEST_PASSWORD;
assert.ok(url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname));
assert.ok(apiKey && email?.endsWith("@example.test") && password, "Use disposable local test credentials");

let token;
async function call(path, method = "GET", body, signed = true) {
  const response = await fetch(new URL(path, url), {
    method,
    redirect: "error",
    headers: {
      apikey: apiKey,
      ...(signed && token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}

const anon = await call("/rest/v1/financial_transactions?select=id", "GET", undefined, false);
assert.ok([401, 403].includes(anon.status), "Anonymous transaction reads are blocked");
const login = await call("/auth/v1/token?grant_type=password", "POST", { email, password });
assert.equal(login.status, 200);
token = login.data.access_token;
assert.ok(typeof token === "string" && token.length > 0, "Expected an access token");

const shop = await call("/rest/v1/rpc/create_business", "POST", {
  p_request_id: randomUUID(),
  p_shop_name: "Financial API test",
  p_owner_name: "Test Owner",
  p_category: "retail",
});
assert.equal(shop.status, 200);
const draft = {
  p_business: shop.data,
  p_request: randomUUID(),
  p_payload: {
    kind: "expense", business_date: "2026-01-20", amount_paise: "50",
    payment_method: "cash", category: "transport",
  },
};
const quote = await call("/rest/v1/rpc/preview_financial_transaction", "POST", {
  p_business: draft.p_business, p_payload: draft.p_payload,
});
assert.equal(quote.status, 200);
assert.equal(quote.data.cash_delta_paise, "-50");
const before = await call(`/rest/v1/financial_transactions?select=id&business_id=eq.${shop.data}`);
assert.deepEqual(before.data, []);
draft.p_confirmation = quote.data.confirmation;
const endpoint = "/rest/v1/rpc/post_financial_transaction";
const obsolete = await call(endpoint, "POST", { ...draft, p_confirmation: "0".repeat(64) });
assert.equal(obsolete.status, 409);
assert.equal(obsolete.data.code, "PT409");
const result = await call(endpoint, "POST", draft);
assert.equal(result.status, 200);
assert.equal(result.data.cash_delta_paise, "-50");
assert.equal(result.data.reference, "KB-1");
const replay = await call(endpoint, "POST", draft);
assert.equal(replay.status, 200);
assert.deepEqual(replay.data, result.data);
const audit = await call(`/rest/v1/financial_audit_events?select=action&transaction_id=eq.${result.data.id}`);
assert.equal(audit.status, 200);
assert.deepEqual(audit.data, [{ action: "post" }]);
const overwrite = await call(`/rest/v1/financial_transactions?id=eq.${result.data.id}`, "PATCH", { note: "Unauthorized edit" });
assert.equal(overwrite.status, 403);
console.log("PASS: real local GoTrue sign-in, read-only preview, stale rejection, posting, replay, audit visibility and immutable transaction permissions");
