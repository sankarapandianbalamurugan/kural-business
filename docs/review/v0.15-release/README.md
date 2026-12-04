# Kural Business V0.15 release review

**Target** — Supabase development project `zvwiiydzkfppjoljabby`, followed by an isolated Vercel preview. Keep the existing production URL on V0.14 until a separate promotion decision. All verification described as local used disposable services. Hosted project state and backups still require verification.

## Final review findings

| Area | Result |
| --- | --- |
| Posting permissions | The previous review commit exposed the original posting function to authenticated callers. Migration 005 now moves it into `kural_private` and revokes direct execution for browser and service roles. Only the staging wrapper can invoke it in the application path. An authenticated API test checks that the old endpoint is unavailable. Migration 003 alone still has the old grant, so deploy all three together. |
| Recovery and acknowledgement | Stage and status never create a financial transaction. The per-user, per-shop slot preserves the confirmed input until the outcome is known. Posting and receipt recording are atomic. Acknowledgement requires the matching request and a completed or review-required state. The generation fence rejects an older tab after acknowledgement. Retrying a completed request with the same input returns its original receipt even after acknowledgement. This protects the reviewed request. A deliberately confirmed new request can represent a second legitimate transaction. |
| Permissions and reconciliation | The server rechecks active owner or manager membership. Authenticated readers are scoped by business RLS. Local SQL, API, browser and contention tests cover stock, dues, allocations, advances, reversals, immutable records and reconciliation. The hosted verification SQL checks configuration and aggregates. Actual cross-business access still needs live testing with two separate development accounts. |
| Historical stock | Preview reports stock immediately before and after the proposed entry on the selected business date and separately shows the current stock before and after. Equal-date records use posting order. |
| Existing design and records | Release hardening changes the database access boundary. It requires no screen redesign. The migrations add financial objects, business-scoped foreign-key support, and one item stock-activity marker which starts as false. Existing account, business, catalog and settings values are preserved. |
| Scale | Suitable for a limited hosted pilot with small histories. Large reports still need pagination and aggregate tuning before a broader release. |

### Local performance

One synthetic shop with 20,000 purchase records, stock movements and supplier ledger entries. PostgreSQL 17 authenticated execution, one local sample. Browser, network and hosting costs are outside these timings.

| Query | Execution |
| --- | ---: |
| First 200 Bills rows | 1.7 ms |
| Final 200 Bills rows using a deep offset | 988 ms |
| First 200 stock history rows | 86 ms |
| First 200 ledger rows | 98 ms |
| Shop summary | 1,830 ms |
| Backdated purchase preview | 65 ms |

The browser currently fetches every matching page before rendering the full list. With 20,000 matching bills that is about 100 requests. Use small pilot datasets to evaluate workflows. Before wide rollout, move Bills and history to bounded server-side cursor pagination, push party search to the server, and measure the summary query on representative tenant histories. The reproducible local benchmark is in `local-performance.sql`.

## Hosted database sequence

1. Verify the dashboard project reference and run `01-hosted-preflight.sql` in SQL Editor. It is read-only and reports aggregate counts without IDs, emails or credentials. Stop if any row says STOP or the query errors. Record the existing-data counts for comparison. Avoid simultaneous changes while comparing counts.
2. Open the development project's **Database → Backups** screen and confirm a recent recoverable point, its timestamp, restore permissions and what the backup covers. A backup is only ready once there is a documented restore target and an authorized recovery operator. If the plan lacks usable backups, arrange a secure supported export and restore rehearsal in a separate development database. The SQL preflight cannot attest to backup or restore readiness. Never paste credentials or dump contents into chat.
3. Run `02-hosted-rehearsal.sql` as one selection. It exercises the exact deployment, including the history inserts and safety assertions, then ends in ROLLBACK. The SQL Editor may warn because the rehearsal executes DDL inside the transaction. Stop on any error. Rerun the read-only preflight to confirm V0.15 remains pending, the financial names are still available, and the baseline counts agree.
4. After explicit approval for the correct project, run `03-hosted-deploy.sql` as one selection. The existing CLI history table is locked before checks. The three changes and their version, name and SQL body are recorded in one transaction. Future CLI pushes can identify these versions as already applied. If a lock times out or a guard fails, the transaction aborts. Recheck the database before attempting another run.
5. Run `04-hosted-verify.sql` and compare existing record counts and the two expected shops from the previous baseline. Confirm all security and reconciliation rows pass. Before any test transaction is posted, reconciliation checks confirm the new schema is consistent with an empty ledger. Repeat them after live testing to validate actual postings.
6. If the database change succeeds but the preview fails, leave V0.14 serving and investigate with preview access disabled. Prefer an approved forward fix. If corruption is suspected, freeze financial writes and restore into a separate environment for validation. Restoring the original project can overwrite writes made after the recovery point and requires separate approval. Keep audit records intact and never use a hosted reset.

The generated scripts share the canonical migration bodies and use a single transaction. Run `python docs/review/v0.15-release/build-sql.py` to regenerate them after any migration change.

## Vercel preview after approval

Use the existing Vercel project and the exact reviewed commit. Branch deployments are currently disabled in `apps/web/vercel.json`. A separately reviewed deployment configuration change can enable previews for this branch only before building that commit or its config-only descendant. Confirm the deployment target is **Preview** and retain the current production alias and V0.14 rollback deployment.

Use root `apps/web`, install `npm ci`, build `npm run build`, output `dist`, Node 24.x and the existing SPA rewrite. Check that the preview scope uses the intended development project in `VITE_SUPABASE_URL` with its publishable key in `VITE_SUPABASE_PUBLISHABLE_KEY`. Enable `VITE_ENABLE_DEV_EMAIL_LOGIN=true` in Preview only if the test workflow needs it. Keep existing Production configuration and use deployment protection where available. Keep service-role keys out of frontend environment settings.

## Live acceptance checklist

Use disposable, clearly named test shops and two separate development accounts. Keep real customer, supplier and financial data out of this exercise.

- Sign in, confirm the selected test shop, switch language and verify the approved mobile and desktop layouts.
- Create a synthetic customer, supplier and item. Confirm old app data remains available and the current V0.14 production URL still works.
- Enter opening stock, a purchase and cash, credit and partial sales. Check dates, paid and outstanding values, stock history and both ledgers.
- Receive and pay amounts with FIFO and manual allocation. Approve and apply an advance, checking that applying it adds no new cash movement.
- Enter an expense and post a valid reversal with a reason. Confirm the original remains visible and linked. Check reversal rejection when dependent allocations remain.
- Start a review in two tabs. Confirm one and verify the stale tab must review again. Simulate a lost response in the test shop and confirm reopening or re-login returns the same receipt and only one posting.
- Sign in separately as the second shop owner. Confirm that it cannot read the first shop's Bills, parties, item histories, reports or pending request, and cannot post to that shop. Where available, verify staff or viewer read access separately from posting restrictions.
- Run the read-only post-verification SQL again after the acceptance transactions. Keep production on V0.14 until separate promotion approval.
