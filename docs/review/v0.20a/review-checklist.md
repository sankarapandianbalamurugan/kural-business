# Interactive review and prioritized checklist

## Access and verification

Open the [private Cloud review portal](https://192962cdc13c8191a3bf3d1e4cf41407--3000--preview.chatgpt.site/login/email) while signed in to the ChatGPT account for this workspace. Use the synthetic login shared in the review message. Use desktop Chrome or the same link on a signed-in mobile browser. This is a Cloud-session service. If the gateway returns 503, use the Windows local package and its `WINDOWS-REVIEW.md` guide.

The production-mode V0.19 build, local email sign-in, real Bills, summary and server sale review were exercised through port 3000 in Chromium. The browser also opened catalog, reporting, stock, ledger, account and settings routes and a seeded invoice, switched to Tamil at desktop width and observed the actual unavailable-provider voice response. The shell's external network policy returned 403 at the tunnel, so loading the owner-facing gateway is a separate check. Native share targets, physical printers and mobile PWA installation are pending. Browser smoke tests ran on the isolated service, with no hosted Supabase access.

## Starting demo data

Kaveri Hardware · காவிரி ஹார்டுவேர் contains three customers, two suppliers, five stocked products, 17 posted activities and two issued invoices. The third sale is available to issue an invoice. The fixture includes sales in several payment states, purchases, a customer collection, supplier payment, openings, an advance, rent and local transport. Before reviewer edits, expected receivables were ₹5,470.00, payables ₹13,665.00 and expenses ₹5,450.00. Use only fictional contacts. Test posts change this disposable demo shop.

## Review in this order

1. **Entry, navigation and layout** — Start signed out. Compare email/phone paths and Tamil/English. Verify shop selection, shop name, dock and quick actions. Compare 390 px mobile, 768 px tablet and 1280 px desktop. Check Tamil at 320 px and long labels, focus order, safe areas and keyboard overlap.
2. **Home and catalog** — Compare stock alert/recent activity/summary cards with Items, Bills and Reports. Search customers and suppliers; inspect archived and no-match views. Add a synthetic party without financial history to review edit/delete eligibility. Inspect locked posted parties and stock-locked units. Review catalog CSV and separate opening-stock CSV draft.
3. **Transactions** — Open every quick action and compare fields, amount formatting, date entry and selection. Try an item sale, amount-only sale, credit sale, purchase, both payments, both openings, stock opening and expense. Compare review vs posted receipt; observe balance, inventory and transaction references. Try invalid quantities or insufficient stock and review blocked/error states.
4. **Payments and recovery** — Compare FIFO with manual allocation. Try an excess payment, consent, fresh review and apply the advance. Check ledger and cash movement. Review stale/recovery messaging if interrupting a request. Use a second tab or reload a staged transaction to inspect resume/posted states without submitting another request.
5. **Bills and invoices** — Search and use every date/type filter. Compare paid, partial and credit records. Open an issued and an unissued invoice, review print/PDF layouts and share availability. Review a reversal with an explicit reason on a transaction created for testing; compare linked records and balances.
6. **Reports and inventory** — Compare summary and filtered totals with ledgers and underlying records. Open expense detail, inventory movement, receivables/payables and costing. Export a filtered CSV and verify fields. Use a date range without activity for empty output.
7. **Settings and account** — Inspect shop profile, invoice options, logo preview, account updates, closure request/withdrawal and logout. Review Help and draft Terms/Privacy. Use a separate synthetic shop for empty-record views if desired.
8. **Voice and PWA** — From More or workspace, inspect voice settings and type a fictional command. Expect unavailable-provider feedback and manual entry fallback. Compare microphone permission prompts and offline/reconnect behavior. Avoid live customer data, live SMS and real external message delivery.
