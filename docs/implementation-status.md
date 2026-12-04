# Kural Business implementation status

Updated for the first V0.16 milestone. Hosted production is V0.14. The V0.15 hosted preflight passed, and its verified backup and restore are still required before hosted migration. Source inspected includes the React routes and services in `apps/web`, the root V0.11 reference app, Supabase migrations and tests, the package and deployment configuration, and environment variable names. The browser app uses a Supabase publishable key. The reference app's demo records, voice shortcuts, local storage and service worker are separate from the React backend.

| Module | Status | Evidence or gap |
| --- | --- | --- |
| Email development sign-in, logout and session restoration | Verified against hosted test environment | Prior V0.13/V0.14 hosting sign-in and re-login. Preview email login remains explicitly gated by configuration. |
| OTP verification and resend | Verified locally | GoTrue fixtures cover phone login. Live delivery and provider setup are external dependencies. |
| Account profile and closure | Partially implemented | Profile schema exists. Editing and closure policy/workflow remain. |
| Onboarding, shop switching and membership RLS | Verified against hosted test environment | Prior two-account isolation. Local authorization suites cover multiple roles. |
| Parties and items | Verified against hosted test environment | Local and prior hosted CRUD and isolation. Item deletion and atomic opening-stock import still need review. |
| Financial preview, staged posting, recovery and reversal | Verified locally | V0.15 regression, browser, API and concurrency suites. Private posting primitive and actor-scoped staged requests are reused. |
| Party edit/delete and item unit locks | Verified locally | Opening balances and financial entries lock party edit/delete. Stock activity locks units, including after reversal. |
| Opening balances/stock, cash/credit/partial sales, purchases, collections, supplier payments, FIFO/manual allocation, advances and expenses | Verified locally | V0.15 SQL, browser and reconciliation. |
| Bills, transaction details and stock/party movement histories | Verified locally | V0.16 adds bounded pages. Search and filters apply on the server for Bills. Long histories still have server-side window calculations. |
| Home dashboard and period financial totals | Verified locally | Business-scoped SQL, V0.16 browser and benchmark. Amounts are returned as integer-paise strings. |
| Detailed sales, purchases and expense report exports | Partially implemented | Period totals CSV exists. Filtered row-level exports and dedicated detail reports remain. |
| Customer/supplier outstanding and stock quantity reports | Partially implemented | Existing party balances, ledgers and item quantity views are live. Dedicated filtering and CSV exports remain. |
| Low-stock alerts | Not started | A reorder threshold and where alerts should appear need definition. |
| Inventory costing and profit | Not started | Valuation, opening cost, returns and applicable tax treatment require an approved accounting method. |
| AI voice, ambiguity and provider workflow | Not started | No real API integration. Provider evaluation and credentials are needed before live verification. |
| GST tax invoices, PDF, WhatsApp and printing | Not started | Existing posted details are ordinary bills. No GST compliance claim. |
| Business settings and shop profile | Partially implemented | Onboarding persists details and defaults. Profile editing, logo, preferences and billing behavior remain. |
| Support, legal and reminders | Partially implemented | Existing links and reference controls need verified policy/contact content and interaction audit. |
| React PWA lifecycle, update and offline policy | Not started | Root reference has separate PWA assets. React installability and Android/iOS reliability remain to be tested. |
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
