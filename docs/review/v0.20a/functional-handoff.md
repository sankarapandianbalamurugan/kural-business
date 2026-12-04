# Functional handoff and user flows

## Behavior to preserve

| Contract | Design requirement and code boundary |
| --- | --- |
| Authentication and authorization | Keep email/OTP/challenge, language and auth separate from shop selection. Respect pending, expired and signed-out states. Navigation guards are convenience. GoTrue and PostgreSQL enforce identity and permission. |
| Shop isolation | Every list, lookup, draft, export and write uses the active shop. Role and active membership checks remain server-side. Never carry draft/receipt context across shop switches. |
| Catalog protection | Preserve the edit/delete lock after *any* party financial activity and unit lock after an item's first stock movement, including reversed movements. Keep legitimate item pricing edits separate. Archive remains available as permitted. |
| Staging and confirmation | Form builds an intent. Server previews canonical paise amounts, discounts, taxes, allocations and stock. Explicit confirmation uses the same payload and digest. A changed material result demands fresh review. |
| Duplicate prevention and recovery | Keep original request UUID, payload, digest and generation. Preserve server-verified unresolved status for the same user and shop across tabs and restarts. Retry the existing request after uncertain results. Acknowledgement follows a posted receipt. Never expose an Action that replaces an uncertain request with a new one automatically. |
| Payment allocation | FIFO and manual allocation are supported. Show excess and require explicit advance consent and fresh review. Applying an existing advance makes no additional cash movement. |
| Financial history and inventory | Use exact integer paise and fixed-scale quantities. Retain deterministic ordering and rounding, historical negative-stock and balance guards, and distinctions between current and dated stock. Keep pricing/tax and costing decisions in the engine. |
| Invoices | Issuing creates an immutable versioned snapshot and reference. Payment/outstanding state is live, and reversal may void the invoice. Preserve print, PDF and user-initiated share choices and consent. |
| Reversal | Start from eligible original; retain the record and reason. Compensating entries restore appropriate stock, allocation and financial impacts. Show link between both records. |
| Reports and reconciliation | Use business-calendar date windows; keep server totals tied to entries and ledgers. Respect paging and export scope. Expose unknown acquisition cost and incomplete profit; never show fabricated totals or costs. |
| Voice | Keep processing and matching behind authenticated service boundaries. A returned voice draft may populate the form; posting still requires server preview and confirmation. Keep permission, unavailable and fallback states distinct. |

## The presentation boundary

- Layout and visuals live in `apps/web/src/components`, feature `.tsx` views, `apps/web/src/styles`, and localized copy. Preserve semantic names, focus and live status announcements when restyling.
- Feature models, services, auth and business providers carry data and session context. Treat React form state as intent and retain field mapping, abort behavior, UUID and validation paths.
- `supabase/migrations` implements database authorization, validation, posting, costing, invoice and read models. `supabase/functions/voice-draft` handles provider calls. These contracts are unchanged in UI refinement.
- Before changing button placement, write down who can use it, what happens in flight, where the result lands and how a failed or uncertain request is recovered.

## User flow inventory

1. First visit → splash → language → phone or dev email → OTP if applicable → select shop or onboard → Home. Returning user → session restore or login → authorized shop. Account → closure request/withdraw. More → confirmed logout.
2. Home → shop switch, stock alert, current balance, recent transaction or report. Dock → Home, Parties, Bills, Items or More. Floating action → grouped entry options → same workspace context.
3. Parties → choose kind → search or archive filter → add/details → eligible edit/archive/restore/delete/CSV or ledger. Items → search → eligible create/edit → details/stock movements or CSV import/export. Opening stock file → validate → form → review.
4. Financial entry → choose parties/items/allocations and amounts → server review → approve excess as advance if applicable → refresh preview → explicit confirmation → success/receipt. On stale or uncertain result → recover existing request or require a fresh review as directed by the server.
5. Bills → date/type/search → details → linked ledger/activity, invoice issue/view/print/download/share, reminder or eligible reversal. Reversal → reason → review → linked compensating entry.
6. Reports → period and rollups → detail filters/pagination/export; summary → inventory or ledger; costing → coverage and valuation. Financial source records remain reachable where linked.
7. More → Shop Settings → update profile/logo/invoice preferences → save or return. Account → update self or request/withdraw closure. Help → contacts if configured and legal draft links.
8. Voice → enablement and permission → record/type → provider response → matched draft/clarification or unavailable → return to manual entry. Draft handoff resumes the same financial flow.
9. PWA → update available → user initiates update. Network unavailable → offline screen or retry context → reconnect.
