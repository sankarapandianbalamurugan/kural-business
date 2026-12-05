# Kural Business product readiness

Baseline application `b7ea893`, release-preparation documentation `57d74da`, branch `feature/v0.20-pixel-accurate-ui`. The owner confirmed the hosted SQL preflight. The hosted backup and exact-artifact restore remain deferred. V0.14 stays in production. Only an isolated synthetic environment is eligible for supervised beta sessions at this point.

- [Invoice, printing and business settings audit](invoice-settings.md)
- [Help, privacy, terms and data-management drafts](help-legal-drafts.md)
- [Beta session plan and templates](beta-plan.md)
- [126 Tamil, English and Tanglish voice scenarios](../../fixtures/beta-voice-evaluation.tsv)

## Product and interaction audit

This review checks the current React routes and settings/financial services against the [V0.19 route and behavior handoff](../../v0.20-ui-refinement-handoff.md), [V0.20.3 workflow validation](../v0.20.3-stability.md) and [V0.21A isolated restore evidence](../v0.21a/README.md). The legacy reference remains separate.

| Module | Working or previously verified locally | Remaining gap, interaction or decision |
| --- | --- | --- |
| Login, onboarding, account | Language selection, hosted V0.14 email, local OTP fixture, onboarding, session restore, logout and shop switching | LIVE SMS deferred. Account closure creates or withdraws a review request. Ownership transfer, administrator completion, response channel and deletion rules are undecided. |
| Home, More, navigation | Current shop, business-date activity, quick actions and five-tab navigation | Validate discoverability with shop owners. Some secondary routes return Home instead of the originating screen, such as Account. Terms/Privacy carry a Login link even from in-app Help. Resolve contextual back behavior as a UX decision. |
| Parties, catalog and recycle bin | Search, CRUD with financial/unit protection, archive/restore, inline item creation, CSV and scoped details | Archive date is unavailable. Item deletion and permanent archive policy need review. WhatsApp manual handoff depends on device/app availability. Explicit item creation is available; automatic creation is absent. |
| Sales, purchases, receipts and expenses | Server-calculated review, immutable posting, date/stock validation, explicit advances, duplicate protection, staged request recovery | A correction reversal and replacement are separate transactions, and the unposted replacement draft is same-tab only. During beta, observe recovery before re-entering payment. |
| Bills, reports and inventory | Search/filters, reversals, ledger views, stock, costing coverage, low-stock alerts and report CSV | Export guard above 25,000 rows asks for a narrower range. Missing opening costs or unknown tax recoverability affect coverage. Historical report latency and explanation of unknown costs need beta observation. |
| Invoice | Ordinary immutable sale snapshot plus live balance, PDF and print, sharing and reminder controls | Section below and [invoice audit](invoice-settings.md). Statutory GST, accessible PDFs, physical print and native device handoff are open. |
| Shop settings | Owner writes with validation and loading/error/save states. See linked audit for field-level effects. | One save error groups multiple causes, including invalid mobile and logo. Better field-specific messages are a UX improvement. Unsupported settings are listed in the audit. |
| Help and legal | Help, bilingual FAQ, configured support link, Terms/Privacy routes and closure request | Support contact and legal texts need approval. Draft usage is visible. There is no unconditional dead contact button. |
| Voice and Scan | Feature-gated voice recording, scoped preferences, draft contract, clarification and manual fallback | Live recognition unverified. No general item scanning, stock/balance voice enquiry, or automatic correction intent. Unconfigured-provider state preserved. |
| Offline/PWA | Prior browser coverage for cache, update and generic offline navigation | Device install and native paths pending. Financial posting requires server review and connectivity. |
| UI and states | Existing panels, cards, fields, navigation and approved Home. Central loading/error/empty pattern on records. | Native confirmation is mixed with custom modals. Invoice rows use paragraphs rather than columns. Settings groups are long on mobile. Test keyboard flow, focus return, narrow layout and screen-reader announcements before broad release. |
| Non-functional controls | No unconditional inert primary action was identified by route and handler review. | Voice, native share, support and WhatsApp actions can be unavailable or hidden by configuration, device or record status. This finding is based on source and existing QA, not a fresh click-through of every role/device combination. |

## Changes in this pass

- Added English/Tamil FAQs for posted bill correction, interrupted payment confirmation and invoice downloads, with a link to the existing account closure review.
- Cleared unsaved-form state after successful profile and Voice settings saves. Account profile fields stay disabled during the save so new edits are not discarded. Cleared successful one-time logo upload/removal controls to avoid unintended replay.
- Added focused bilingual Help and invoice content tests. No new financial rules, provider settings, approved visual redesign or migrations.

## Decisions and release gates

| Feature | Current behavior and limitation | Options and recommended approach | Impact and gate |
| --- | --- | --- | --- |
| Hosted access and backups | Preflight passed per owner. Exact hosted backup and restore deferred. | Approved personal-machine backup and isolated restore, followed by owner approval for exact candidate. | Blocks hosted beta and launch. Local synthetic sessions can proceed. |
| Beta scope and operator | No hosted candidate acceptance. | Start with supervised synthetic usability sessions. Approve invite list, test shops and incident owner before real data. | Blocks unsupervised/real-data beta. |
| GST and tax documentation | Ordinary sales document includes recorded tax and optional GSTIN. | Keep ordinary invoices for exercises. Obtain accountant/legal validation of supported seller types, invoice fields, credit notes, numbering and tax handling. | Blocks GST-dependent beta tasks and statutory claims. |
| Discounts and billing | Item/line fixed or percentage discounts. No agreed off-bill adjustment policy. | Keep current rules. Decide whether a requested change is a line discount, overall discount, rounding or amount-only sale before implementation. | Affects till reconciliation. Conditional commercial gate if advertised. |
| Catalog and stock lifecycle | Explicit inline item creation, stock lock and archival protections. | Keep explicit creation. Decide whether automatic drafts, item archive/delete or larger opening-stock imports are needed. | Training impact. Ordinary synthetic beta can proceed. |
| Stock cost and report policy | Costing warns when source prices or tax recovery are unknown. | Retain incomplete-coverage warnings. Agree acquisition evidence, recoverable tax and supported operational vs statutory reports with accountant. | Blocks reliance on complete profit/valuation where inputs are unknown. |
| Sharing, reminders and printing | Manual summary handoff, PDF, four formats, no scheduler. | Pilot device-native sharing and physical printers first. Decide whether full PDF sharing or reminder automation is in scope. | Physical validation gates print/reliability claims. Manual PDF available in beta. |
| Support and legal | Existing routes and request flow. Contact may be unavailable. | Approve official contact, legal entity, publication and incident handling. Review drafts with legal. | Blocks external real-data beta and launch. |
| Retention and closure | Operators can review requests; app leaves account and records active. | Approve retention periods, owner handover, verification, exports and deletion/anonymization matrix before implementing execution. | Blocks account closure promises and commercial launch. |
| Voice, Scan and login channels | Live AI/SMS deferred; no production scanning workflow. | Keep manual entry and approved development email where applicable; decide target login channel, provider, retention and opt-in separately. | Blocks provider-dependent beta and marketing claims. |
| Mobile distribution | Browser acceptance available; device and printer matrix pending. | Test real Android/iOS installation, native share and supported printers before publishing compatibility. | Needed for device-specific claims. |
| Multi-shop operational permissions | Owner, manager and viewer behavior locally tested; closure/ownership handover tracked separately. | Approve account onboarding, staff membership administration and recovery operator. | External beta requires an owner-led access and removal procedure. |

## Voice evaluation instructions

Use a synthetic shop and treat the TSV as a text evaluation set, with the shop date set to 5 December 2026 in Asia/Kolkata. There are 42 business scenarios with independent Tamil, English and Tanglish utterances for each. Decimal strings are expressed in rupees or item units as the existing draft contract expects. JSON supplies every field, using null or an empty array for unknowns. Product-level expectations are in the next-state column. Language variants share the same semantics. Spoken unit aliases and input spacing may normalize. Assume no implicit consent to post, reverse, or apply an advance. Queries and corrections currently fall back to manual workflows and do not invent new intents. Run model accuracy and acoustic evaluation separately using approved speakers and providers when authorized.

Local validation parsed all 126 expected payloads against the shared voice schema. This verifies fixture structure. Speech recognition and provider accuracy were outside this pass.

## Validation results

- TypeScript, ESLint, 46 web tests and the Vite production build passed. The main minified chunk still exceeds Vite's 500 kB advisory limit.
- All 13 legacy pricing, stock, CSV and isolation assertions passed.
- Chromium generated eight PDFs and verified the A4, A5, 58 mm and 80 mm page dimensions in both languages. Unit tests checked contact, date, line, tax, discount and balance text. Physical output and native share remain pending.
- Invoice settings, voice permissions and financial reconciliation SQL suites passed on disposable local PostgreSQL.
- The isolated two-account Chromium financial suite passed, including posting, inventory and backdated review, ledgers, expenses, reversals, stale confirmation, interrupted request recovery, shop isolation and responsive Tamil/English layouts.
- Application changes are in commit `ae25241`. This package is documentation and synthetic test material. Hosted Supabase, Vercel production and main were untouched.
