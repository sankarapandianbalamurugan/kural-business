// Run against a disposable Docker PostgreSQL container after all migrations.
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
const post = (id, payload) =>
  `select public.post_financial_transaction('${business}','${id}','${JSON.stringify(payload)}'::jsonb)->>'id';`;
const stock = { item_id: item, quantity_thousandths: "1000", unit_paise: "50" };
const sale = { kind: "sale", business_date: date, paid_paise: "100", expected_total_paise: "100", payment_method: "cash",
  lines: [{ ...stock, unit_paise: "100" }] };
const expense = { kind: "expense", business_date: date, amount_paise: "50", payment_method: "cash", category: "other" };
sql(`begin; ${setupActor} ${post(request(), { kind:"opening_stock", business_date: date, lines:[stock] })} commit;`);

const first = session(`${begin}
${setupActor}
${post(request(), sale)}
select 'SALE_LOCKED';
select pg_sleep(2);
commit;
`, "SALE_LOCKED");
assert.equal(await first.ready, true);
const competing = session(`${begin}
${setupActor}
${post(request(), sale)}
commit;
`);
assert.equal((await first.done).status, 0);
const deniedSale = await competing.done;
assert.notEqual(deniedSale.status, 0);
assert.match(deniedSale.err, /23514.*Invalid historical stock balance/);
assert.equal(sql(`select quantity_thousandths from public.financial_inventory_balances where business_id='${business}';`), "0");
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='sale';`), "1");

const sameRequest = request();
const receipt = session(`${begin}
${setupActor}
${post(sameRequest, expense)}
select 'DUPLICATE_LOCKED';
select pg_sleep(2);
commit;
`, "DUPLICATE_LOCKED");
assert.equal(await receipt.ready, true);
const retry = session(`${begin}
${setupActor}
${post(sameRequest, expense)}
commit;
`);
const posted = await receipt.done;
const replayed = await retry.done;
assert.equal(posted.status, 0);
assert.equal(replayed.status, 0);
assert.equal(replayed.out.trim(), posted.out.split("\n")[0]);
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='expense';`), "1");

const revocation = session(`${begin}
update public.business_members set active=false where business_id='${business}' and user_id='${actor}';
select 'REVOKE_LOCKED';
select pg_sleep(2);
commit;
`, "REVOKE_LOCKED");
assert.equal(await revocation.ready, true);
const latePost = session(`${begin}
${setupActor}
${post(request(), expense)}
commit;
`);
assert.equal((await revocation.done).status, 0);
const revoked = await latePost.done;
assert.notEqual(revoked.status, 0);
assert.match(revoked.err, /42501.*Active owner or manager required/);
assert.equal(sql(`select count(*) from public.financial_transactions where business_id='${business}' and kind='expense';`), "1");

console.log("PASS: concurrent final-unit sales, repeated request and membership revocation ordering");
