// Disposable local fixtures only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const {
  KURAL_TEST_SUPABASE_URL,
  KURAL_TEST_SUPABASE_KEY,
  KURAL_TEST_EMAIL,
  KURAL_TEST_PASSWORD,
} = process.env;
const url = new URL(KURAL_TEST_SUPABASE_URL);
assert.equal(url.protocol, "http:");
assert.equal(url.hostname, "127.0.0.1");
assert.ok(
  KURAL_TEST_EMAIL?.endsWith("@example.test") &&
    KURAL_TEST_PASSWORD &&
    KURAL_TEST_SUPABASE_KEY,
);
let token;
async function call(path, payload, status = 200) {
  const response = await fetch(new URL(path, url), {
    method: payload ? "POST" : "GET",
    redirect: "error",
    headers: {
      apikey: KURAL_TEST_SUPABASE_KEY,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const result = await response.json();
  assert.ok(
    [status].flat().includes(response.status),
    `${path}: ${response.status}, ${result.code ?? ""}`,
  );
  return result;
}
const rpc = (name, args, status) => call("/rest/v1/rpc/" + name, args, status);
const exposedViews = [
  "financial_summary",
  "financial_stock_history",
  "financial_ledger_history",
];
for (const view of exposedViews)
  await call("/rest/v1/" + view, undefined, [401, 403]);
await rpc(
  "financial_submission_status",
  { p_business: randomUUID() },
  [401, 403],
);

token = (
  await call("/auth/v1/token?grant_type=password", {
    email: KURAL_TEST_EMAIL,
    password: KURAL_TEST_PASSWORD,
  })
).access_token;
const shop = await rpc("create_business", {
  p_request_id: randomUUID(),
  p_shop_name: "Recovery " + randomUUID().slice(0, 6),
  p_owner_name: "Test Owner",
  p_category: "retail",
});
const scope = { p_business: shop };
const status = () => rpc("financial_submission_status", scope);
const payload = {
  kind: "expense",
  business_date: "2026-01-20",
  amount_paise: "125",
  payment_method: "cash",
  category: "rent",
};
const quote = await rpc("preview_financial_transaction", {
  ...scope,
  p_payload: payload,
});
const makeAttempt = (gen, digest = quote.confirmation) => ({
  ...scope,
  p_request: randomUUID(),
  p_payload: payload,
  p_confirmation: digest,
  p_generation: gen,
});
let state = await status();
assert.deepEqual(state, { state: "none", generation: null });
const a = makeAttempt(null),
  b = makeAttempt(null);
const stage = (attempt) => rpc("stage_financial_submission", attempt);
const submit = (id) =>
  rpc("submit_staged_financial_transaction", { ...scope, p_request: id });
const acknowledge = (id) =>
  rpc("acknowledge_financial_submission", { ...scope, p_request: id });
const attempts = await Promise.all([stage(a), stage(b)]);
assert.deepEqual(attempts[0], attempts[1]);
const { request } = attempts[0];
assert.deepEqual(await status(), { state: "pending", request });
assert.equal(await acknowledge(request), false);
assert.equal(
  (await call(`/rest/v1/financial_activity?business_id=eq.${shop}`)).length,
  0,
);
const outcomes = await Promise.all([submit(request), submit(request)]);
assert.deepEqual(outcomes[0], outcomes[1]);
assert.equal(outcomes[0].state, "posted");
assert.equal(await acknowledge(request), true);
assert.deepEqual(await submit(request), outcomes[0]);
const completed = request === a.p_request ? a : b;
assert.deepEqual(await stage(completed), outcomes[0]);
assert.deepEqual(
  await stage({ ...completed, p_generation: request }),
  outcomes[0],
);
assert.deepEqual(await status(), { state: "none", generation: request });
const late = await stage(request === a.p_request ? b : a);
assert.deepEqual(late, { state: "none", generation: request });
const stale = makeAttempt(request, "0".repeat(64));
assert.equal((await stage(stale)).state, "pending");
const rejected = await submit(stale.p_request);
assert.deepEqual(rejected, {
  state: "review_required",
  request: stale.p_request,
  payload,
});
assert.equal(await acknowledge(stale.p_request), true);
const entries = await call(
  `/rest/v1/financial_activity?business_id=eq.${shop}`,
);
assert.equal(entries.length, 1);
const summary = await call(`/rest/v1/financial_summary?business_id=eq.${shop}`);
assert.equal(summary[0].cash_movement_paise, "-125");
assert.equal(summary[0].expense_paise, "125");
assert.equal(summary[0].receivable_paise, "0");
assert.equal(summary[0].payable_paise, "0");
console.log(
  "PASS: recovery stage and posting races, durable original receipt, late-tab fencing, stale recovery and report reconciliation.",
);
