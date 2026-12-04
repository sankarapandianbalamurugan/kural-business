// Run against a disposable Docker PostgreSQL container after migration 003 and before migration 005.
// Uses synthetic accounts and committed fixtures to exercise independent sessions.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const container = process.argv[2];
if (!container || !/^kural-finance(?:-[a-z0-9]+)*-db$/.test(container)) {
  throw new Error("Pass the name of a disposable kural-finance-*-db Docker container");
}
const command = ["exec", "-i", container, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"];

function sql(source) {
  const result = spawnSync("docker", command, { input: source, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

function session(source, marker = "") {
  const child = spawn("docker", command, { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  let err = "";
  let signal;
  const ready = new Promise(resolve => { signal = resolve; });
  child.stdout.on("data", data => {
    out += data.toString();
    if (marker && out.includes(marker)) signal(true);
  });
  child.stderr.on("data", data => { err += data.toString(); });
  const done = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", status => {
      signal(false);
      resolve({ status, out, err });
    });
  });
  child.stdin.end(source);
  return { ready, done };
}

const actor = randomUUID();
const request = () => randomUUID();
const date = "2026-01-20";
const setupActor = `set local role authenticated; set local request.jwt.claim.sub='${actor}';`;
const begin = `\\set VERBOSITY verbose
begin;
set local lock_timeout='8s';
`;
const business = sql(`
  insert into auth.users(id,aud,role) values ('${actor}','authenticated','authenticated');
  begin;
  ${setupActor}
  select public.create_business('${request()}','Concurrency Fixture','Test Owner','retail');
  commit;
`);
assert.match(business, /^[0-9a-f-]{36}$/);
const item = sql(`
  begin;
  ${setupActor}
  insert into public.items(business_id,name,unit,sale_paise,purchase_paise)
    values ('${business}','Last unit','Piece',100,50) returning id;
  commit;
`);
assert.match(item, /^[0-9a-f-]{36}$/);
const quote = payload => {
  const token = sql(`begin read only; ${setupActor}
    select public.preview_financial_transaction('${business}','${JSON.stringify(payload)}'::jsonb)->>'confirmation';
    commit;`);
  assert.match(token, /^[0-9a-f]{64}$/);
  return token;
};
const post = (id, payload, token) =>
  `select public.post_financial_transaction('${business}','${id}','${JSON.stringify(payload)}'::jsonb,'${token}')->>'id';`;
const stock = { item_id: item, quantity_thousandths: "1000", unit_paise: "50" };
const sale = { kind: "sale", business_date: date, paid_paise: "100", expected_total_paise: "100", payment_method: "cash",
  lines: [{ ...stock, unit_paise: "100" }] };
const expense = { kind: "expense", business_date: date, amount_paise: "50", payment_method: "cash", category: "other" };
const opening = {kind:"opening_stock", business_date:date, lines:[stock]};
const stockToken = quote(opening);
assert.equal(sql(`select count(*) from kural_private.financial_counters where business_id='${business}';`), "0");
const stockPost = session(`${begin}
${setupActor}
${post(request(), opening, stockToken)}
select 'STOCK_LOCKED';
select pg_sleep(2);
commit;
`, "STOCK_LOCKED");
assert.equal(await stockPost.ready, true);
const unitChange = session(`${begin}
${setupActor}
update public.items set unit='Box' where id='${item}';
commit;
`);
assert.equal((await stockPost.done).status, 0);
const deniedUnit = await unitChange.done;
assert.match(deniedUnit.err, /23514.*Item unit is locked/);
assert.equal(sql(`select unit from public.items where id='${item}';`), "Piece");

const saleToken = quote(sale);

const first = session(`${begin}
${setupActor}
${post(request(), sale, saleToken)}
select 'SALE_LOCKED';
select pg_sleep(2);
commit;
`, "SALE_LOCKED");
assert.equal(await first.ready, true);
const competing = session(`${begin}
${setupActor}
${post(request(), sale, saleToken)}
commit;
`);
assert.equal((await first.done).status, 0);
const deniedSale = await competing.done;
assert.notEqual(deniedSale.status, 0);
assert.match(deniedSale.err, /PT409.*Review required/);
assert.equal(sql(`select quantity_thousandths from public.financial_inventory_balances where business_id='${business}';`), "0");
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='sale';`), "1");

const sameRequest = request();
const expenseToken = quote(expense);
const receipt = session(`${begin}
${setupActor}
${post(sameRequest, expense, expenseToken)}
select 'DUPLICATE_LOCKED';
select pg_sleep(2);
commit;
`, "DUPLICATE_LOCKED");
assert.equal(await receipt.ready, true);
const retry = session(`${begin}
${setupActor}
${post(sameRequest, expense, expenseToken)}
commit;
`);
const posted = await receipt.done;
const replayed = await retry.done;
assert.equal(posted.status, 0);
assert.equal(replayed.status, 0);
assert.equal(replayed.out.trim(), posted.out.split("\n")[0]);
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='expense';`), "1");

const secondItem = sql(`begin; ${setupActor}
  insert into public.items(business_id,name,unit,sale_paise,purchase_paise)
    values ('${business}','Second item','Piece',100,50) returning id;
  commit;`);
const secondOpening = {...opening, lines:[{...stock,item_id:secondItem}]};
const obsoleteUnitToken = quote(secondOpening);
const editedUnit = session(`${begin}
${setupActor}
update public.items set unit='Box' where id='${secondItem}';
select 'UNIT_LOCKED';
select pg_sleep(2);
commit;
`, "UNIT_LOCKED");
assert.equal(await editedUnit.ready, true);
const staleOpening = session(`${begin}
${setupActor}
${post(request(), secondOpening, obsoleteUnitToken)}
commit;
`);
assert.equal((await editedUnit.done).status, 0);
assert.match((await staleOpening.done).err, /PT409.*Review required/);
assert.equal(sql(`select count(*) from public.financial_stock_movements where item_id='${secondItem}';`), "0");

const customer = sql(`begin; ${setupActor}
  insert into public.parties(business_id,kind,name) values ('${business}','customer','Payment race')
  returning id; commit;`);
const credit = {kind:"sale", business_date:date, party_id:customer,
  amount_paise:"150", paid_paise:"0"};
sql(`begin; ${setupActor} ${post(request(), credit, quote(credit))} commit;`);
const collection = {kind:"collection", business_date:date, party_id:customer,
  amount_paise:"100", payment_method:"cash", allow_advance:true};
const paymentToken = quote(collection);
const firstPayment = session(`${begin}
${setupActor}
${post(request(), collection, paymentToken)}
select 'PAYMENT_LOCKED';
select pg_sleep(2);
commit;
`, "PAYMENT_LOCKED");
assert.equal(await firstPayment.ready, true);
const stalePayment = session(`${begin}
${setupActor}
${post(request(), collection, paymentToken)}
commit;
`);
assert.equal((await firstPayment.done).status, 0);
assert.match((await stalePayment.done).err, /PT409.*Review required/);
assert.equal(sql(`select due_paise || ':' || advance_paise from public.financial_party_balances where party_id='${customer}';`), "50:0");
const updatedPayment = JSON.parse(sql(`begin read only; ${setupActor}
  select public.preview_financial_transaction('${business}','${JSON.stringify(collection)}'::jsonb);
  commit;`));
assert.equal(updatedPayment.advance_amount_paise, "50");
assert.equal(updatedPayment.allocations[0].amount_paise, "50");
sql(`begin; ${setupActor} ${post(request(), collection, updatedPayment.confirmation)} commit;`);
assert.equal(sql(`select due_paise || ':' || advance_paise from public.financial_party_balances where party_id='${customer}';`), "0:50");

const supplier = sql(`begin; ${setupActor}
  insert into public.parties(business_id,kind,name) values ('${business}','supplier','Stock race supplier')
  returning id; commit;`);
sql(`begin; ${setupActor} ${post(request(),secondOpening,quote(secondOpening))} commit;`);
const purchase = {kind:"purchase",business_date:date,party_id:supplier,paid_paise:"0",
  lines:[{...stock,item_id:secondItem,unit_paise:"75"}]};
const afterOpeningSale = {...sale,lines:[{...stock,item_id:secondItem,unit_paise:"100"}]};
const oldStockSale = quote(afterOpeningSale);
const buying = session(`${begin}
${setupActor}
${post(request(),purchase,quote(purchase))}
select 'PURCHASE_LOCKED';
select pg_sleep(2);
commit;
`, "PURCHASE_LOCKED");
assert.equal(await buying.ready,true);
const selling = session(`${begin}
${setupActor}
${post(request(),afterOpeningSale,oldStockSale)}
commit;
`);
assert.equal((await buying.done).status,0);
assert.match((await selling.done).err,/PT409.*Review required/);
sql(`begin; ${setupActor} ${post(request(),afterOpeningSale,quote(afterOpeningSale))} commit;`);
assert.equal(sql(`select quantity_thousandths from public.financial_inventory_balances where item_id='${secondItem}';`),"1000");

const revocation = session(`${begin}
update public.business_members set active=false where business_id='${business}' and user_id='${actor}';
select 'REVOKE_LOCKED';
select pg_sleep(2);
commit;
`, "REVOKE_LOCKED");
assert.equal(await revocation.ready, true);
const latePost = session(`${begin}
${setupActor}
${post(request(), expense, expenseToken)}
commit;
`);
assert.equal((await revocation.done).status, 0);
const revoked = await latePost.done;
assert.notEqual(revoked.status, 0);
assert.match(revoked.err, /42501.*Active owner or manager required/);
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='expense';`), "1");

console.log("PASS: final-unit sales, concurrent unit edits, duplicate requests, stale payment reviews, concurrent purchase/sale and membership revocation");
