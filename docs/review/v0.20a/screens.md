# V0.20A screen inventory

Audited against the React routes and the feature components at `b43011b`. This expands [the original handoff](../../v0.20-ui-refinement-handoff.md). A view listed after another view on the same path is component state. URL parameters and filters do not confer access.

## Shared behavior

- Private routes restore the session, require an active membership where applicable, and show the shop context. Without a session go to entry. Without a shop go to shop selection or onboarding. Unsupported routes return to the app entry.
- Shop data views generally have loading, empty, error and retry states. Filtered empty results and permission-denied states should be distinguished from an empty shop. Buttons are disabled where prerequisites or permissions fail and while relevant requests are pending. Error text and confirmation should remain visible near the affected action.
- Shop layouts share the shop header, navigation dock and locale provider. The workspace transaction menu opens as a dialog with grouped actions and closes by dismissal or selection. It leads to the transaction routes below.
- Roles are enforced by PostgreSQL RLS and RPCs. An active member can read permitted shop data. Owners manage shop settings. Sensitive financial or catalog mutations are subject to role, record status and operation-specific checks. Client-side controls mirror server permissions.

## Entry, identity and shop context

| Screen and route | Entry, actions and destination | Components, backend, fields and states |
| --- | --- | --- |
| Splash `/splash` | Cold start and unauthenticated entry → language or signed-in shop flow. | Auth layout and session restore. Startup/loading, blocked storage or setup, transition. |
| Language `/language` | Entry or workspace language control → login or existing session flow. Choose English or தமிழ். | Locale provider and language buttons. Current choice persists where storage is available. No business writes. |
| Phone login `/login` | Entry or email alternative → OTP. Terms and Privacy links. | Auth form, normalized Indian mobile number, GoTrue OTP send. Invalid number, sending, send failure, configured local OTP, live SMS unavailable in this preview. |
| Dev email login `/login/email` | From entry when dev flag is enabled → business routes after signing in. | Email and password required. Disabled while signing in, invalid credentials, offline/auth errors. Real local GoTrue session. |
| Verify OTP `/verify` | Phone login → shop flow. Edit phone or resend. | OTP code and session challenge. Missing challenge, invalid/expired code, resend cooldown, success and failure. |
| Business onboarding `/onboarding` | No memberships or create shop → workspace. | Business form and idempotent create RPC. Shop name, owner name and valid category. Setup error, submitting, retry, success. |
| Business selection `/businesses` | After login with multiple shops or from shop header → selected workspace. | Membership cards and shop switch. Empty, loading, active selection, stale or inaccessible membership, create shop. |
| Logout `/logout` | More or account flows → login. | Confirmation, cancel, pending, error and signed-out states. Clears active session context. |
| Account `/account` | More → edit own account/profile or return. | Profile fields and callable self-service closure request/withdraw controls. Loading, saved, validation/error, requested/withdrawn. Closure is a request, with a reason and explicit action. |
| Terms and Privacy `/terms`, `/privacy` | Auth and Help → read and return. | Localized draft legal content. Public routes. Owner policy approval pending. |
| Help `/help` | More → support or legal links. | Help cards and configured support phone links. Contact unavailable when configuration is absent. |
| Shop Settings `/settings/shop` | More → Profile and receipt/invoice preferences. | Owner save RPC. Shop name, owner, category, optional contact/address/GSTIN; receipt prefix/paper/footer, logo, tax-inclusive default and WhatsApp preference. Validate text, formats and image. Logo preview/replace/remove; saved/failed and read-only permission states. |

## Workspace and catalog

| Screen and route | Entry, actions and destination | Components, backend, fields and states |
| --- | --- | --- |
| Home `/` | Dock or onboarding → shop selector, quick actions, recent records, alerts and reports. | Dashboard cards, summary queries, receivables, payables, stock alerts and recent activity. Loading/error/empty and permission states. |
| More `/more` | Dock → reports where linked, settings, account, help, logout and voice links where enabled. | Navigation cards. Feature and permission dependent actions. |
| Customers and Suppliers `/parties` | Dock → kind tabs, search, active/archive list, add, details, overflow or ledger. | Search and records-state components. Query name/mobile within shop. Empty active/archived/no matches; unavailable and loading. CSV download scoped to the selected list. |
| Party add/edit/details `/parties` | Row or add action → return to filtered list, ledger or relevant transaction. | Name required, optional mobile validated, type fixed by tab. Opening balance is a separate confirmed transaction. Active/archived, mutation pending/saved/failed. Existing financial history locks edit/delete even after reversal. Archive/restore and eligible delete are separate actions, with destructive delete confirmation. |
| Items `/items` | Dock → search, list, add, details, overflow, CSV actions and stock links. | Names, prices and stock indicators read from catalog and stock read models. Search/no matches/empty, loading, archived and error states. |
| Item add/edit/details `/items` | Add or row → catalog, stock history or stock import/entry. | Required name/unit and valid decimal prices, tax mode, optional discounts and low-stock threshold. Stock is a read model. Unit locks after first posted movement. Pricing edits remain eligible. Pending/save/error and locked or archived controls. |
| Catalog CSV import and export `/items` | Items overflow → choose CSV, review rows, process or cancel. | CSV parser, header/field checks, duplicate and invalid row feedback. Import submit/error/result, export/download and file-picker cancellation. |
| Opening stock CSV `/items/opening-stock-import` | Items overflow → upload, validate, inspect/import draft → transaction entry/review. | Parse matched items and quantities, reject invalid or duplicate rows. Opening inventory is staged/posted through finance. Import does not silently change stock. |
| PWA overlays, any route | Update prompt → accept update or continue. Offline → reconnect and retry. | Manifest, service worker and update banner. Private auth and financial data are network dependent. |

## Financial entry and submission

Every entry uses `/transactions/new/:kind`. A shop member reaches it from the global menu, a contextual action or a prior record. Authorized writers preview with `preview_financial_transaction` and use staged RPCs to commit. Common fields include business date and optional note where supported. Server rejects invalid date, limits, shop/party/item mismatch and stale confirmation. Loading, validation, empty choices, request failures and disabled submit apply to all forms.

| Screen / kind | Required inputs and choices | Entry and destinations |
| --- | --- | --- |
| Add Sale / `sale` | Item lines with item, quantity and pricing, or an amount-only total. Paid amount/method as applicable; customer required when money remains due. Discounts and tax displayed per applicable line. | Quick action or customer context → review → receipt/Bill details. Stock shortages block posting. |
| Add Purchase / `purchase` | Supplier, one or more item lines, quantities/prices; paid amount and method where applicable. | Quick action → review → receipt/Bill details. Review distinguishes dated stock from current stock. |
| Payment Received / `collection` | Customer, amount, method, FIFO or manual bill allocation. Excess requires explicit approval. | Quick action/party context → review and ledger/Bill details. |
| Supplier Payment / `payment` | Supplier, amount, method, FIFO or manual bill allocation. Excess requires explicit approval. | Quick action/party context → review and ledger/Bill details. |
| Customer and Supplier Opening Balance / `opening-customer`, `opening-supplier` | Matching party, positive amount and date; server validates historical balances. | Quick action → review → party ledger. |
| Apply Advance / `apply_advance` | Party with available advance, amount and eligible allocation. | Quick action → review → related ledger/bills. No new cash receipt. |
| Opening Stock / `opening_stock` | Item, quantity and cost information as supported; multiple lines can originate from CSV. | Quick action or import → review → inventory and activity. |
| Expense / `expense` | Amount, payment method and expense category; note if appropriate. | Quick action → review → expenses and Bill details. |
| Reversal / `reversal` | Original transaction and reversal reason, validated by engine. | Eligible Bill details → review → linked immutable original and reversal. |
| Review and advance confirmation / same transaction path | Authoritative total, paid/pending, unit pricing, discounts, tax, allocations, advance and date-specific inventory; edit or explicitly confirm. | From valid draft. Separate advance consent triggers fresh preview. Busy, stale review, insufficient stock or allocation errors preserve the appropriate draft. |
| Recovery / same transaction path | Inspect unresolved request status, resume submission or acknowledge a posted receipt. | From interrupted confirmation or re-entry; server-protected user/shop scope and original request identity. Pending, uncertain, posted, stale generation and retry states. |
| Posted receipt / same transaction path | Verify reference and result, go to Bill details or start another entry. | From confirmed posting or recovered posted request. Acknowledge the existing request. |

## Bills, invoices, reports and voice

| Screen and route | Entry and actions | Components, backend, fields and states |
| --- | --- | --- |
| Bills `/bills` | Dock → search by party, type/date filters, open row. | Includes All, Today, This Week, This Month, Last Month and custom range. Business calendar, newest first, references, amounts and paid/partial/unpaid/reversed status. Invalid range, no results, loading/error. |
| Bill details `/bills/:id` | Bills, activity, reports or posted receipt → linked records, invoice, reminder or reversal. | Financial lines, payment state and allocations. Scoped ID lookup and totals. Missing/inaccessible, reversed, ineligible actions disabled. Reminder sharing requires consent and usable contact. |
| Sale invoice `/bills/:id/invoice` | Eligible sale details → issue, view, print, PDF or supported share. | Immutable issued snapshot plus live settlement status; unissued/issued/void. Issue confirmation/pending/error; print stylesheet and paper sizes; PDF/share busy, unavailable or failed. WhatsApp support is manual and opt-in. |
| Summary `/finance/summary` | Home or Finance links → reports, ledgers and inventory. | Server summary rows including stock, balances and expenses. Empty and error states. |
| Reports `/finance/reports` | Home or More → period, rollups and detailed reports. | Server analytics/cards for financial and inventory activity, including expenses; filter/date validation, empty, incomplete cost, loading and retry. |
| Detailed reports `/finance/report-details` | Rollup links or reports → filtered table/list, next page, CSV and related record. | Keyset read models; date, party/item/type filters where applicable. List paging and bounded export are distinct. No results, export pending/error, oversized export requires narrower filters. |
| Costing `/finance/costing` | Reports → costs and profit coverage. | Server costing data, unvalued stock/incomplete profit are explicit. Loading, empty and error. |
| Inventory and movements `/finance/inventory` | Items or Finance links → current stock, item selection and movement history. | Available quantity and prior movements; stock changes only via posted transactions. No selection/no movements, empty inventory, loading/error. |
| Customer and supplier ledgers `/finance/ledger` | Parties or Finance links → select party, recent entries and related bills. | Server receivable/payable/advance balances and ledger activity. Customer/supplier context, no party/no entries, loading and error. |
| Voice `/voice` | Workspace voice action → record or type, clarify/match draft, hand off to manual transaction review. | Feature flag, shop setting, microphone support/permission, audio limits and authenticated endpoint. Recording, processing, timeout, unavailable provider, clarification and manual fallback. Provider-supported success states require a configured provider. |
| Voice settings `/voice/settings` | Voice/settings link → enable voice and tune matching/clarification. | Owner-only preferences, settings loading/saved/error and read-only/disabled state. Provider readiness is independent of the toggle. |
