# V0.22 functional refinement review

Baseline `372f9cd9a7de3af37c1357f82cb2f4e5e6559d68`. All new writes in QA used disposable synthetic businesses. Hosted Supabase, the existing Vercel Preview, and V0.14 production were outside the verification environment.

| Issue | Root cause and change | Verification |
| --- | --- | --- |
| KB-001 | Items previously offered a low-stock threshold but no opening quantity in the item form. Items now hands a separately labelled optional quantity into the existing server-reviewed opening movement after creating the catalogue row. A pending or abandoned draft contributes zero stock. Item Details lets an owner or manager resume a separate first-stock entry. | Staged SQL and browser. A confirmed 150 units survive refresh and appear in movement history. |
| KB-002 | The sale form displayed a present-day balance while the server checks the selected date and all subsequent movements in posting order. Migration 013 adds the server's date quantity and allowable deduction to stock rejection details without changing the invariant or a successful quote. | Isolated SQL, including a backdated sale with sufficient stock on the date but insufficient headroom for a later sale. |
| KB-003 | The stock history card left the relationship between signed delta and running total implicit. It now shows previous stock, stock in/out, resulting stock, effective date and recorded time. | Isolated SQL and browser. No historical hosted records were inspected or modified. |
| KB-004 | The Home split labelled the original pending amount. It now shows current outstanding for the selected sales period, based on the same server bill rows as Recent Activity and Bills. Entry-time cash remains labelled separately. Existing explicit manual and reviewed automatic allocation behavior is unchanged. | Customer and supplier partial/full payment, unrelated bill preservation, unallocated advance and reversal in SQL. Existing reconciliation covers dashboard, ledgers, reports, cost and invoice snapshots. |
| KB-005 | Confirmed posting previously left the user on the receipt/editor flow. For ordinary confirmed and acknowledged submissions, return to Bills or the originating party or item view with a success notification. Correction flows retain their existing recovery checkpoints. The posting server and durable request identity remain authoritative. | Opening-stock save and return with status toast in browser, staged recovery API regression. |
| KB-006 | The sale FAB opened a broad menu. It now links directly to Add Sale. Voice stays available on the sale form when configured. Additional financial actions remain in Home, Parties, Items and More. | First click reaches the sale form without a dialog. |
| KB-007 | Modules rendered plain empty copy. The shared bilingual component covers the primary lists, recent activity, stock history, ledgers, detailed reports and Recycle Bin, including search/filter variants. Existing loading and API error branches are retained. | Empty Items browser state and bilingual responsive routes. |
| KB-008 | More used a generic settings shortcut. The profile card now shows the active shop name and initials, and offers a direct editing link for the owner. Other roles retain settings access subject to the existing server rules. | More at 320, 390, 768 and 1280 px in English and Tamil. Existing API tests enforce owner-only changes. |

## Product owner checks

- Add a synthetic item with 150 bags. Review and confirm opening stock. Confirm that stock on Item Details stays 150 after a refresh. Purchase 2,000 and sell 100, then compare the three movement cards and the 2,050 balance.
- Try a sale above stock and a sale dated before the purchase. Check the dated stock message. Verify the rejected drafts leave inventory unchanged.
- Record a ₹10,000 customer sale with ₹4,000 paid, then two ₹3,000 allocations. Check the original sale at ₹6,000, ₹3,000 and ₹0 outstanding. Repeat for a supplier and compare party ledgers and reports.
- Check cancellation, successful return destinations, the Add New Sale FAB, empty lists and search, and the shop card in English and Tamil.

## Database release gate

Migration `20261203001300_inventory_diagnostics.sql` replaces a private calculation function while retaining privileges and its successful response contract. It appends one field to an existing security-invoker view. It contains no historical-row writes. The UI tolerates the earlier view shape and a legacy rejection without structured details.

If a hosted item still shows zero, first inspect its opening-stock transaction, original and reversed movements, and selected date under authorized read-only access. A missing opening movement is not a corrupt balance. Validate quantities with the owner and use a confirmed opening movement or the supported reversal/correction workflow as appropriate. Do not replay a recorded movement or patch historical rows. Any hosted use of migration 013 and any reconciliation writes require owner approval. The review branch has Vercel automatic deployment disabled until the database dependency is approved.

The repository also has a separate Vercel integration for its legacy root. GitHub reported that integration built an earlier review-branch push even though the current Vite project did not. The repository root now applies the same branch-specific deployment gate. Neither gate changes the production branch or a production alias.

## Hosted release checkpoint

- The full legacy financial browser suite passed with automatic return assertions for ordinary transactions. Invoice PDF and print, payment reminders, stale confirmation, durable recovery receipts, interrupted requests, concurrent tab retry, correction, financial reconciliation, and cross-business isolation assertions still run.
- A second browser suite verified the item list return, abandoned opening stock, an interrupted double-click and retry producing exactly one stock movement, secondary empty states in English and Tamil, and live customer/supplier balances across Home, Bills, Bill Details, party details, ledgers, dashboard summary, and detailed reports.
- The More edit link updated the synthetic shop in the database, the Home header and the More card. The original fixture name was then restored. The older V0.14 and previous Preview clients passed isolated sign-in and catalogue checks against the 013 schema. The previous Preview also loaded stock history.
- The single-migration transaction was rehearsed on a disposable pre-013 schema. The opening-stock quote and digest compared byte-for-byte across migration. Function/view ownership, permissions, security-invoker mode, and schema/data checks passed. Only history version 013 was added.
- The stock diagnostic uses a read-only transaction scoped to one exact shop and item. Authorized operators can use posting numbers, movement deltas and reversals to trace the unexpected quantities without changing historical rows. The hosted item was not inspected.
- A fresh hosted backup and offline restore are required before running 013. The package has separate read-only preparation and approval-gated application commands. Hosted verification and live Preview deployment remain pending.
