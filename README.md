# Kural Business

## V0.14 — Parties and Items

The V0.14 review branch restores Customers, Suppliers, and Items in the React workspace. The active shop scopes each list, edit, import, and export. Business records come from Supabase. Owners and managers can make changes. Active staff and viewers have read access. Switching shops clears the catalogue screen's selections and search state.

- Parties support contact search, add, details, edit, archive, restore, eligible deletion, and CSV export. Parties marked as having transactions can still be archived. The database prevents editing their contact details and deleting them.
- Items support item and unit details, independent sale and purchase prices, tax modes, discounts, search, add, edit, and CSV import/export. Import accepts this release's template or export, verifies up to 500 rows, and saves the batch as a single database insert.
- Opening balances and stock tracking are pending. The catalogue stores prices in integer paise. It provides no posting or stock-update operation. A future posting function must set `parties.has_transactions` in the same database transaction as any party-linked entry, including opening balances, and retain database foreign keys to referenced parties.

Review `supabase/migrations/20261203000200_parties_items.sql` before deploying. It expects the V0.13 migration to be present. Apply only the new migration after approval. There is no import from the V0.11 browser demo. Keep the V0.13 Vercel deployment serving its existing release until V0.14 and the migration are approved.

For local database testing, run the rollback-only `supabase/tests/parties_items.sql` after both migrations on a disposable database. The PostgreSQL tests check financial-field constraints, cross-business reads and writes, permission boundaries, protected party records, and membership revocation. From `apps/web`, run `npm run lint`, `npm test`, and `npm run build`. From the repository root, run `node test-items.cjs` for the V0.11 regression suite.

---

## V0.13 — Authentication and business onboarding

The React app starts with a branded splash while Supabase restores the session. On a first visit, users choose English or Tamil, then sign in with a real SMS OTP. A verified user without a shop goes to onboarding. Returning users open an authorized shop or choose one from the shop picker. The workspace uses the V0.11 colors, controls and five-menu navigation. Only authentication, onboarding and shop selection work against the backend in this release. The remaining workspace modules show their migration status.

### Temporary development email login

Set `VITE_ENABLE_DEV_EMAIL_LOGIN=true` in the development app's environment and restart or rebuild the app. Signed-out users then land on **Email login** and can choose **Mobile login** to use the existing OTP flow. Leave the flag unset or false in other builds. Email login uses Supabase's password sign-in for an existing, confirmed development account. Account creation stays with the project administrator. The same session, business onboarding function and RLS policies apply to both login methods. An SMS provider is unnecessary for this development flow.

### Run locally or in Codex Cloud

Use Node.js 24 LTS for the current React build. This keeps the build on the 24.x line while allowing patch and minor updates.

```sh
cd apps/web
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/` locally. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` through the shell, Codex environment settings, or ignored `apps/web/.env.local`. Only a browser publishable key belongs in Vite settings. The local Vite development server accepts a loopback HTTP Supabase URL. Production builds require HTTPS.

For a Codex Cloud preview, use a port with an HTTP preview in the cloud environment settings. For example, if port 3000 is configured and free, run `npm run dev -- --host 0.0.0.0 --port 3000` from `apps/web` and open that port through Codex's authenticated preview. The browser also needs access to the project's Supabase hostname. Keep V0.11 on its separate origin as described below.

### Apply and test the database migration locally

Install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), Docker, and `psql`. From the repository root, use a disposable local project:

1. Run `supabase init` once to generate `supabase/config.toml` if it is missing. Use a unique local project ID if multiple projects share the machine. Leave seed data empty.
2. Run `supabase start` to start the local stack and apply the initial migration. To reapply migrations from scratch on this **disposable local stack**, run `supabase db reset --local`. This resets the local database and its test users.
3. Run the SQL checks against that same disposable stack. Use the local database connection URL supplied by the CLI, kept in your shell as `KURAL_LOCAL_DB_URL`.

   ```sh
   psql "$KURAL_LOCAL_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/auth_businesses.sql
   ```

The migration creates profiles, businesses, memberships and settings. RLS limits profile and tenant reads. The onboarding RPC is the only authenticated path to create a business, its owner membership and default settings. The RPC commits all three together and reuses the result for a retry with the same request ID and details. Business and membership administration beyond onboarding requires a separately authorized operation.

### Configure local test OTPs

Use a synthetic phone number in E.164 form with an Indian mobile prefix supported by the form. In the **local** `supabase/config.toml`, update the existing sections with the following keys, preserving the other generated settings:

```toml
[auth]
enable_signup = true

[auth.sms]
enable_signup = true
enable_confirmations = true
max_frequency = "60s"

[auth.sms.test_otp]
"<country-code-and-mobile-digits>" = "<private-six-digit-test-code>"
```

Replace the mapping placeholders with the synthetic number's digits including its country code, omit the leading plus in the mapping key, and choose a six-digit code privately. Keep this test mapping out of version control and hosted deployments. Restart the local stack with `supabase stop` followed by `supabase start` to reload Auth configuration. Set the app's URL to the local API URL, typically `http://127.0.0.1:54321`, and use the local **Publishable** key from `supabase status` with a current CLI. Enter the ten national digits in the app, request OTP, and enter the configured test code. Supabase validates it and issues the local session. Test numbers configured this way require no SMS delivery.

### Deploy to the hosted development project after approval

Review `supabase/migrations/20261203000100_auth_businesses.sql` against the target schema. After explicit approval, authenticate the CLI with access to the development project and run these commands from the repository root. If the checkout lacks CLI config, run `supabase init` first without adding any test OTP mapping.

```sh
supabase link --project-ref <development-project-ref>
supabase db push --dry-run
supabase db push
```

Confirm that the dry run targets the intended development project and lists only approved migrations before pushing. In Supabase Dashboard, enable the Phone provider under **Authentication → Sign In / Providers → Phone**, allow phone signups, and configure the approved SMS provider. Confirm India SMS sender, template and delivery requirements with that provider. Review the Terms and Privacy pages before accepting real users. Run a controlled development OTP and onboarding check after deployment, then verify cross-business access with separate development accounts.

### Tests

From `apps/web`, run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. From the repository root, run `node test-items.cjs` for V0.11. React tests use injected service fixtures for session, OTP and onboarding states. The SQL suite uses actual PostgreSQL privileges and policies, runs in a transaction and rolls back its fixtures. The V0.13 browser smoke test also exercised real GoTrue and PostgREST against disposable local PostgreSQL with a server-configured test OTP. Hosted SMS delivery is a separate deployment check.

---

## V0.12 — Production foundation

V0.12 adds a React, strict TypeScript, Vite and Tailwind workspace. The five-tab shell, English/Tamil language selection, reusable UI components, route guards and financial utilities are available for review. The workspace shows the status of each pending module and contains no business records. The functional V0.11 reference remains at the repository root.

### Run the V0.12 workspace

Use Node.js 22.13+ on the 22.x line or Node.js 24+.

```sh
cd apps/web
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. The review routes are `/`, `/parties`, `/bills`, `/items` and `/more`. Onboarding entry points are `/splash`, `/language`, `/login` and `/verify`. Business setup, selection and logout routes sit behind the session guard. Live authentication is unavailable in this release.

The app runs without an environment file. `apps/web/.env.example` lists the future Supabase HTTPS URL and browser publishable key variables. Never place a service-role key, secret key or database credential in any `VITE_*` variable. The Supabase client factory is prepared for the next phase.

### Run the V0.11 reference on its own origin

From the repository root, serve a copy containing only the legacy assets.

```sh
reference_dir=$(mktemp -d)
cp index.html app.js config.js style.css sw.js manifest.webmanifest icon-192.png icon-512.png "$reference_dir/"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$reference_dir"
```

Open `http://127.0.0.1:8080/` for the reference. Use separate origins for deployed builds too. The legacy service worker has root scope on its origin, and browser storage is scoped by origin. The React build ships without a service worker and stores only its language preference under `kural-production:locale`. Use the V0.11 reference with demo data only.

### Project layout and checks

- `apps/web/src/app` contains the route tree and error boundary.
- `components`, `styles` and `i18n` contain reusable controls, V0.11 design tokens and bilingual labels.
- `features` contains the workspace, authentication and business-selection scaffolding.
- `domain` contains exact paise and thousandth-quantity calculations, pricing, transaction draft validation and chronological stock checks.
- `lib` contains service contracts and the Supabase client factory.

From the root, run `node test-items.cjs` for V0.11. From `apps/web`, run:

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

### Next implementation task

Wire Supabase Auth in staging, then add business membership, owner onboarding and RLS before exposing business data. Implement atomic, idempotent manual posting with auditable reversals, historical financial and stock validation, integer paise, advances, oldest-unpaid-first or manual invoice allocation, and basic non-GST receipts. New shops start empty. Leave V0.11 data in its reference environment. Statutory GST invoices and AI voice are later phases.

---

# Kural Business V0.2
Local demo; never enter real financial data. Run `python -m http.server 8080` in this folder and open http://localhost:8080. HTTPS required for installation outside localhost. Existing v1 local storage is reused on the same origin. Back up demo data before changing versions.

Updates: Home/Parties/Bills/Items/More navigation; voice entry shortcut; searchable parties and party detail/ledger; party-specific transactions; bill filters and CSV export; print bill detail; day book; standalone item catalogue preview; settings and scan placeholder. Existing manual sales, purchases, payments, expenses and business switching retained. Catalogue stock is manual and not linked to transactions. CSV is not XLSX; printing is browser print, not a tax invoice. No OCR, AI, OTP, cloud sync, construction sites, returns, reminders or secure backend. Partial Tamil translations. HTML/CSS/JS, not React. Syntax checked only; browser and financial end-to-end testing pending.

## V0.3 reference redesign
Lime, sage, cool grey, white surfaces, capsule navigation and outline icons are inferred from the supplied screenshot. Manrope/Noto Sans Tamil are preferred if installed; system fonts are the offline fallback. CSS variables are centralised; Tailwind config is a migration mapping, not a compiled Tailwind build. Existing V0.2 local workflows and storage key are retained. No live authentication, database, speech processing, OCR, construction sites or full translations are implemented. Do not enter real financial data. Visual browser QA remains pending.

## V0.4 dashboard refinement
- Preserves the V0.3 local-storage schema and lime/grey CSS tokens.
- Shop switcher in header; period filters use India-local dates, Monday-start weeks and calendar months.
- Sales received/pending refer to amounts at initial sale entry; later collections are tracked in party outstanding, not allocated to individual invoices by this prototype.
- Five compact actions, transaction cards, details and share text (native share when supported, copy fallback).
- Three-dot menu explicitly awaits the approved five competitor actions. No destructive operation added.
- Voice FAB opens the existing voice page. Recording/STT/AI not connected; recording and processing animation not simulated.
- Dashboard scroll area reserves space above the fixed controls. Existing navigation and other modules retained.
- Chromium component smoke test with in-memory storage and sample records passed: Today/Week/Month, business switch, card details, share fallback, pending menu, voice routing, Tamil toggle and no horizontal overflow at 320/360/390/430/768/1280px. Real hosted PWA, persistence, native sharing, full financial and device tests still required; environment blocked browser URL navigation.
- Do not use real business data. Supabase, authentication, invoice allocations and AI remain pending.

## V0.5 Parties refinement
Customers default on initial load; tab queries are restored independently and cleared when switching businesses. Party lists search names and phone numbers, show counts, initials, and signed balance direction. Add actions open the existing form, with an explicit opening advance option. Dashboard due totals no longer net unrelated party advances against outstanding debts. Existing transaction workflows remain unchanged; standalone advance payment recording is not implemented. Local storage only; live network and loading states require backend integration. Browser component tests used injected HTML/CSS/JS and simulated local storage (navigation to local URLs was blocked in the test environment), not installed PWA tests. Checks: tab/search/clear, details, opening advance creation, Tamil list labels, horizontal overflow and dock separation at 320, 360, 390, 430, 768, 1280 px. Syntax checked. No verified external Mobbin audit for this revision.

## V0.6
Shared party creation form, optional positive opening balance, contact picker (where supported) or single-contact VCF import, browser speech recognition with limited rule-based transcript extraction, contextual headers and back navigation. Existing advances are preserved. Speech extraction is not a connected LLM and does not support arbitrary spoken numbers. Review all fields before saving. Native speech and contact picker require compatible browsers and permissions. Local browser storage only; no production use. Browser execution in this environment was blocked; syntax checked only.

## V0.7 customer details
- Customer/Supplier Details header: back, party actions, CSV export. Shared compact party balance and bill cards, local search/filter, sticky actions.
- Receivable reminder: editable English/Tamil message; WhatsApp/SMS launch composer, copy fallback. Sharing sends text, not an automatic message or payment.
- Bill actions: print, duplicate draft, edit via retained cancelled original plus replacement, delete via cancellation (no physical removal). Old records remain in party history. Reports and balances exclude cancelled records. Cancellation that would create unsupported advance is blocked.
- PDF uses browser print / Save as PDF, not a generated GST invoice or direct PDF download. Existing transactions without time metadata show date only. Bill balances are initial-entry values; later payments are party-level, not invoice allocations.
- Archive is allowed only when settled and history is preserved; archived records remain visible and cannot receive new transactions. Permanent deletion only for unused zero-balance parties.
- Test: Node syntax and VM tests of balance, correction guard, cancelled history, period summary and markup passed. Chromium navigation blocked by environment administrator; browser UI, sharing, print, responsive, and full regression tests not verified. Supabase and AI remain pending; demo browser storage only. No returns/refund workflow added.

## V0.9 — Bills and Add Sale
- Unified business history includes recorded opening balances and cancelled/replaced records. Legacy opening balances have unknown dates and appear only in unbounded date views. Date presets use India-local dates and Monday-start weeks. CSV exports the current filtered view.
- Four primary tabs; Items remains available under More. Floating Add Sale offers manual and voice transcript entry on Home, Parties and Bills. General voice assistant remains under More.
- Voice uses browser speech recognition and limited explicit numeric phrase extraction, not production AI. Unmatched names or missing amounts require manual review. No automatic posting.
- Opening balances are read-only; sale return/refund creation remains deferred. Existing supported bill actions retained. Later payments are not allocated to individual invoices.
- Node syntax and 12 isolated logic assertions passed. Chromium navigation was blocked by administrator policy; UI, microphone, sharing, responsive and end-to-end tests remain unverified. Local storage is not a production database.

## V0.10 — Items and stock management
- Restores Items as a primary navigation tab, with catalogue search, stock status, item details and dedicated creation/editing forms.
- Independent sales and purchase prices, inclusive/exclusive tax flags, fixed or percentage discounts; discount is deducted before adding tax for exclusive prices. This is a price calculation, not GST invoicing.
- Opening stock quantity, acquisition cost, date and optional low-stock threshold. Opening stock is not a financial purchase and is not editable after creation.
- Item-linked confirmed purchases add stock; confirmed sales subtract it. Cancelled/replaced transactions do not contribute. Quantity arithmetic uses thousandths; unit prices use integer paise. Negative stock is rejected when confirming or cancelling a transaction. No historical movement is inferred for pre-V0.10 bills; existing catalogue stock is the starting stock. Amount-only sales and free-text non-catalogue lines do not update inventory.
- CSV import template, preview, validation, duplicate checks and confirmation; CSV export can be opened in Excel. Native XLSX import/export not included. Opening stock cost is not a current inventory valuation method. Item voice filling uses a limited comma-separated transcript, not production AI. Tamil labels are partial.
- Local browser storage remains demo-only. Live backend, concurrent write guarantees, secure attachments, GST compliance, production AI, native mobile/hosted PWA testing and full regression testing are pending.
- Validation: Node syntax and 13 isolated pricing, stock, CSV and business isolation assertions passed. Chromium navigation was blocked by the environment; actual UI interactions/responsive checks were not verified.

## V0.11 — More, Shop Profile, Settings & Support

Run `python -m http.server 8080` inside this folder and open `http://localhost:8080`. The application is a **local-storage development prototype**, not a secured business service. Do not enter real customer/financial information.

### Updated functionality
- More: grouped profile, settings, invoice, support, legal and local exit links. Existing business switching, reports, voice and scan-status links are retained. The five-menu navigation is unchanged; More stays active on its subpages.
- Shop profile: edit shop name, owner, mobile, email, type, address, GSTIN format and logo (PNG/JPEG/WebP <= 350 KB). New receipt previews use the current profile. Existing transactions are not rewritten.
- Shop-specific automatic preference persistence and rollback on local storage errors. Voice billing toggle gates supported sale/purchase entry; exact catalog name matching and customer confirmation on voice sales; off-bill total permission; optional customer WhatsApp share prompt; confirmed new catalog entries; default tax mode on new items. Browser speech processing and extraction remain limited; no production AI or scanning integration. New purchases may link newly created catalog items in the same local commit; a newly cataloged item from a sale begins at zero stock and the originating untracked sale remains untracked, avoiding invented opening inventory.
- Non-GST receipt display controls, current shop logo and details, future-only invoice prefix, footer, A4/A5/58mm/80mm CSS print sizes, sample preview and browser print/save PDF. Actual printer support depends on browser/device. New catalog-selected lines retain tax and discount snapshots when applicable; historical or manually overridden prices without recorded details do not get fabricated breakdowns. No statutory GST invoice generation, tax filing or direct thermal-printer connection.
- Refer a Friend: public HTTPS link required; no reward program. Native sharing when supported and copy fallback. Support: genuine configured contact only. Local exit preserves data but is NOT secure logout.

### Production configuration
Edit `config.js` with the actual `publicUrl` (HTTPS), `supportPhone` and `supportWhatsApp` (international format with +), and reviewed `termsText` and `privacyText`. Empty values intentionally show an unavailable/draft notice. Do not treat development notices as final legal policies. Secure Supabase authentication, database/RLS and real session termination remain pending. Shop contact details are manually entered, not verified registered numbers. Receipt text sharing does not attach a logo/PDF; logo is displayed in printable preview. Full English/Tamil coverage and external sharing/device verification remain pending.

### Tests
`node --check app.js` and `node test-items.cjs` passed (13 previous pricing, stock, CSV, isolation assertions). Chromium component harness used inline application assets and simulated local storage; localhost navigation was blocked by environment policy. Tested More navigation, profile save, voice preference update, shop isolation, invoice preview, local exit/data retention and 48 horizontal overflow checks (8 routes x 6 widths). No authenticated server, PWA installation, physical printer, WhatsApp/SMS, live speech provider or full regression test was performed.
