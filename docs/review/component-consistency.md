# Component consistency review

The update uses the approved Home composition and the V0.11 light surfaces, lime actions, sage accents, compact density and typography. Existing financial and authorization services are intact. The release candidate is on `feature/v0.20-pixel-accurate-ui`, implementation commit `11ca3d3`. No hosted configuration, database migration or production deployment is part of this change.

| Finding | Completion |
| --- | --- |
| 1. Floating sale action | One compact Add New Sale button. The scroll area reserves clearance above the FAB and dock. Secondary party and bill details use the available dock space. The action is absent on More, settings, catalog forms and transaction stages. Quick manual entries and the configured Voice entry remain in the action sheet. |
| 2. Header and shop | Reduced shop-switcher typography. The shell shows the selected shop only on Home. Secondary screens show their own headings with a shared back affordance. Records such as invoices and settings still display shop information where it belongs. |
| 3. Bottom navigation | Home, Parties, Bills, Items and More show the dock in list mode. The workspace route layout and shared back-header marker hide it on the secondary routes and in-place catalog forms and details. |
| 4. Sale tabs | Item based and Amount only use the same segmented buttons as Customers and Suppliers. Existing draft fields and mode behavior are preserved. |
| 5. Transaction review | Back and Edit return to the draft with its values intact. Confirm & Save is primary and Cancel is secondary in the sticky footer. Cancelling a live review uses the app's existing unsaved-work confirmation. Mandatory advance and discrepancy acknowledgement remain conditional gates. |
| 6. Recent activity | Shared card now puts reference and date first, then party, compact transaction type, share and vertical options. The total and current outstanding balance use server-returned values. Posted correction, reversal and duplication stay in the existing menu workflow. |
| 7. Bills | One search row with labelled filter and calendar icons, all date modes and an applied-filter state. Browser history restores filters after Back. The shared card also powers Bills. Details use the same header actions and remove the extra View Bills link. Sales invoices remain available from details and options. |
| 8. Parties | Segmented tabs show actual unfiltered active record counts after load. Creation, archive and restore refresh counts. One top-right CSV icon exports the current tab and search. |
| 9. Customer details | Shared party summary emphasizes receivable, shows contact and offers Send Reminder when a phone and positive outstanding receivable are available. Receive Payment and the FAB are preserved. One bill CSV action is in the header. Ledger CSV is available in the ledger. |
| 10. Supplier details | Uses the same summary and card history. Pay Supplier, Add Purchase and the ledger remain. A supplier payable or an advance does not establish that a supplier owes the shop. The existing model provides no supplier-reminder case for these balances. |
| 11. Items | Import and Export are single, compact header actions. Opening stock import stays inside Import. The existing catalog CSV parser and reviewed opening stock workflow are intact. |
| 12. Shared components | Workspace shell provides back behavior and navigation visibility. SectionHeader, segmented tabs with optional counts, ActivityCard and TransactionTypeTag, BillActions, IconSelect, PartyDetails and StickyActionFooter share layout. Existing Button, Search, Field and Dialog are reused. |
| 13. Visual hierarchy | Compact spacing and real amounts at the application viewport sizes. Contextual catalog create actions remain in the scrolling content so they cannot overlap the FAB. |
| 14. Functional guards | No changes to authenticated financial RPC contracts, shop isolation, stock posting, review digests, posting, recovery or reversal rules. |
| 15. Quality assurance | English and Tamil browser layout checks used 320, 390, 768 and 1280 px widths. Review comparisons use 390 px source captures, with the existing reference above the current implementation in the sheets. |

## Local verification

- TypeScript, ESLint, production build, 47 web tests and 13 legacy assertions passed. The Vite large-chunk advisory remains.
- The two-account Chromium financial regression passed, including review Edit and Cancel, customer and invoice reminder text, CSV, PDF, stock, reconciliation, interruptions, corrections and shop isolation. WhatsApp handoff is inspected locally. No message was sent.
- The Chromium voice fixture regression passed microphone capture, cancel, unavailable fallback, draft handoff, explicit confirmation and isolated posting. No live provider was used.
- Responsive Chromium checks covered Home, Bills, bill details, Parties, customer and supplier details, Items, Import and More in Tamil and English. A separate check exercised Party CSV export and real amount-only review in both languages.
- The local OTP fixture browser test passed protected navigation, onboarding, catalog creation, business switching, logout and re-login. No live SMS was used.
- Seven database suites passed in a fresh disposable database at their supported migration levels. The suites exercise auth, catalog, financial engine, reporting, invoice settings, voice permissions and reconciliation.
- Physical thermal printing, OS-native sharing and live AI/SMS were outside this local pass.

The supervised beta preview remains on its previously approved build. Hosted migration still requires the verified backup and successful isolated restore. V0.14 remains in production.
