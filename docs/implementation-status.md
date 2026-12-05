# Kural Business implementation status

Updated for the first V0.16 milestone. Hosted production is V0.14. The V0.15 hosted preflight passed, and its verified backup and restore are still required before hosted migration. Source inspected includes the React routes and services in `apps/web`, the root V0.11 reference app, Supabase migrations and tests, the package and deployment configuration, and environment variable names. The browser app uses a Supabase publishable key. The reference app's demo records, voice shortcuts, local storage and service worker are separate from the React backend.

| Module | Status | Evidence or gap |
| --- | --- | --- |
| Email development sign-in, logout and session restoration | Verified against hosted test environment | Prior V0.13/V0.14 hosting sign-in and re-login. Preview email login remains explicitly gated by configuration. |
| OTP verification and resend | Verified locally | GoTrue fixtures cover phone login. Live delivery and provider setup are external dependencies. |
| Account profile and closure review | Verified locally | Self-service profile update, durable request and withdrawal. Actual account removal remains pending operator, ownership and retention policy. |
| Onboarding, shop switching and membership RLS | Verified against hosted test environment | Prior two-account isolation. Local authorization suites cover multiple roles. |
| Parties and items | Verified against hosted test environment | Local and prior hosted CRUD and isolation. Item deletion and atomic opening-stock import still need review. |
| Financial preview, staged posting, recovery and reversal | Verified locally | V0.15 regression, browser, API and concurrency suites. Private posting primitive and actor-scoped staged requests are reused. |
| Party edit/delete and item unit locks | Verified locally | Opening balances and financial entries lock party edit/delete. Stock activity locks units, including after reversal. |
| Opening balances/stock, cash/credit/partial sales, purchases, collections, supplier payments, FIFO/manual allocation, advances and expenses | Verified locally | V0.15 SQL, browser and reconciliation. |
| Bills, transaction details and stock/party movement histories | Verified locally | V0.16 adds bounded pages. Search and filters apply on the server for Bills. Long histories still have server-side window calculations. |
| Home dashboard and period financial totals | Verified locally | Business-scoped SQL, V0.16 browser and benchmark. Amounts are returned as integer-paise strings. |
| Detailed sales, purchases, receipts, supplier payments, expenses, cash flow and reversals | Verified locally | Date, party, item and type filters where applicable. Full filtered CSV, current bill balances clearly labeled. |
| Customer/supplier outstanding and stock reports | Verified locally | Current outstanding and stock snapshots, dated stock movements and filtered CSV. |
| Low-stock alerts | Verified locally | Owner/manager item-level optional decimal threshold persists. Movement-derived counts and item links are available. |
| Inventory costing and gross profit | Verified locally | Moving weighted average replay. Missing opening costs, taxed purchases with unknown recoverability, amount-only sales and unsafe reversals affect coverage. No statutory or operating profit claim. |
| Voice recording, extraction contract, catalog matching, clarification and form handoff | Verified locally | Synthetic audio and provider fixtures, shop-scoped settings/quota and existing explicit financial confirmation. |
| Live AI provider integration and speech recognition | DEFERRED | No provider spend or live testing authorized. Local voice infrastructure and manual fallback are preserved. |
| Ordinary sale invoices, PDF and print | Verified locally | Immutable issue snapshot, live payment and reversal state, Tamil/English PDF, and A4/A5/thermal layouts. Statutory GST invoices remain pending. |
| Business settings and shop profile | Verified locally | Owner-authorized update, protected logo, invoice and print preferences, new-item tax default and manual WhatsApp control. |
| Support, legal and reminders | Partially implemented | Help and about, configurable support links and live-balance reminders. Final legal copy and verified support contact await approval. |
| React PWA lifecycle, update and offline policy | Verified locally | Manifest and icons, worker asset caching, generic offline navigation and an update control. Android/iOS installation and physical printers remain unverified. |
| Hosted migration and backup / restore rehearsal | External dependency blocked | Owner-controlled database access and verified recovery gate required. Prior approved deployment restrictions apply. |
| Production readiness of V0.15+ | Implemented but unverified | Modules that work locally still require hosted testing, backup verification and deployment approval. |

## V0.16 reporting rules

Reporting periods use the selected shop's database timezone and posted business date. Weeks start Monday; today, week and month stop at the current business date. Custom endpoints are inclusive. Currency comes from business settings, currently constrained to INR.

Sales, purchases, payment collections, supplier payments and expenses show authoritative posted totals in paise, with a reversal applied on the reversal date to its original transaction category. Original posted totals already reflect the engine's rounding, discounts and tax treatment. Cash inflow and outflow are classified from signed movement, and advance utilization has no new cash movement. Current receivable and payable balances come from financial party balances. These period reports are operational reports. GST compliance, valuation and profit require separately verified rules.

## Audit priorities

- Existing placeholder Home card has been replaced where Finance is available. Standalone reference controls remain reference work for V0.18.
- Bills previously fetched every match and filtered party names in JavaScript. The current branch caps Bills and history reads to 51 records per request, including one lookahead.
- The existing summary view remains available for V0.15 compatibility. Full-history window/aggregate queries should continue to be profiled before broad release.
- Hosted credentials, storage configuration, provider setup, and hosted backup completeness were outside this local milestone. No hosted changes were made.

## V0.16 milestone verification

The isolated GoTrue/PostgREST browser suite passed sign-in, financial workflow regression, dashboard navigation, custom-period report reconciliation, and rejection of another business's dashboard request. TypeScript, lint, the production build and 30 application tests passed. Migration 006 ran on the isolated application database and on a separate local benchmark database.

On the 20,000-transaction synthetic benchmark, a single local authenticated sample measured about 953 ms for the old deep-offset Bills query, 2.1 ms for a 51-row cursor query at a comparable depth and 106 ms for a custom dashboard query over the full fixture history. The custom purchase total reconciled to 1,000,000 paise. These are PostgreSQL execution times only. Production workload measurements are pending.

## V0.16 completion

Migration 007 adds optional item thresholds, an invoker stock alert view and invoker detail/export RPCs. Exports use one database snapshot, omit internal identifiers, preserve Tamil/English text and neutralize formula-like text. More than 25,000 matching rows returns an explicit error requiring narrower filters. Outstanding and stock summary reports show current balances. Stock movements and financial activity use business dates. Period totals and item-filtered figures use posted line values and reversals. The detailed list is paged; the export is independent of the active page.

Migration 008 adds invoker, read-only costing reports. The rules and coverage limits are in [the costing policy](v0.16-costing.md). Book values recompute after backdated postings. Unknown costs suppress complete profit or valuation. Missing bill references show the first 50 and the coverage counts reflect all relevant transactions. Operating results remain unavailable pending expense coverage rules. Taxed purchases need recoverability evidence before they can contribute known inventory cost.

Verification in disposable PostgreSQL and isolated Supabase covered weighted-average costing, discounted purchases, tax-exclusive revenue, fractional sales, unknown opening costs, taxed-purchase uncertainty, amount-only sales, backdated replay, stock thresholds, expense and financial reconciliation, sale/purchase reversals, filter accuracy and cross-shop access denial. Browser coverage includes the detailed report, a downloaded CSV, unavailable costing, and the existing transaction and recovery flows. The 20,000-row local export and valuation reconciled. The benchmark measures database execution only and can be repeated with `supabase/tests/financial_reporting_performance.sql`.

Hosted migrations, backup/restore verification and production deployment remain separate gates. V0.17 has an [implementation report](v0.17-implementation.md). The real provider adapter is configured only when a server secret is supplied. Live verification is pending.

Comparable final local PostgreSQL sample on the expanded 20,000-row fixture:

| Query | Execution |
| --- | ---: |
| Bills deep offset | 925 ms |
| Bills deep cursor, 51 rows | 1.9 ms |
| Dashboard across full fixture | 92 ms |
| Detailed export, 20,000 rows | 2.78 s |
| Inventory replay across full fixture | 1.22 s |

The earlier costing query was cancelled during the large-fixture run. The final query groups line costs in a single pass and joins sale reversals and tax records before calculating outputs. No persisted cost cache or financial write is introduced.

## V0.19

See the [QA report](v0.19-qa-report.md), [functional test matrix](v0.19-functional-test-matrix.md), and [known issues](v0.19-known-issues.md). Device and hosted verification remain separate from local results. The [V0.20 handoff](v0.20-ui-refinement-handoff.md) documents screen behavior and protected financial contracts.

## V0.20.3 beta preparation

See the [product-readiness and beta review package](review/beta-readiness/README.md) for current settings behavior, invoice formats, unresolved product decisions, legal drafts, usability tasks and 126 contract-validated multilingual voice scenarios. English and Tamil Help now covers posted corrections, interrupted payments and PDF downloads. Successful Account and Voice settings saves clear unsaved-form tracking, and successful logo saves clear one-time upload/removal controls.

The hosted preflight passed per the product owner. The exact hosted backup and isolated restore remain mandatory before any approved hosted migration. V0.14 remains in production. Physical printing, device-native sharing, live AI and live SMS require separate verification.
