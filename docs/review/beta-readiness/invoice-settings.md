# Invoice, print and business settings review

## Invoice and sharing

| Check | Behavior and evidence |
| --- | --- |
| Shop and customer | Shop name and optional address, phone, email, GSTIN and logo are snapshotted at issue. Customer name and optional phone, or Walk-in, are shown. A full statutory buyer address/tax-id workflow is unavailable. |
| Invoice identity | Server generates the prefix/posting-number reference. Document displays the business transaction date and a separate issued date. The issued label currently uses the date part of the server timestamp. Test issuance around local midnight before promising local-calendar issue dates. |
| Line content | Uses posted item description, quantity, unit, unit price, discount, recorded tax and line total. Amount-only sales show a separate label. The displayed price, discount and tax use recorded values. Inclusive pricing can be made clearer without changing arithmetic. |
| Totals and receipts | Total and paid/outstanding at issue are immutable. Current paid and outstanding are additionally displayed. Reversed invoices display VOID and suppress share/reminder. |
| A4 and A5 | PDF generation sets exact page sizes. Browser print uses CSS paper size and margins. Test long invoices, page breaks and header hierarchy before physical acceptance. |
| 58 mm and 80 mm | PDF and browser print use fixed 180 mm page height. Driver behavior, auto-cut, scale, margin, receipt length, Tamil glyph legibility and multi-page receipts require actual printer tests. |
| PDF download | Browser generates raster pages for Tamil shaping. Text selection, tagged accessibility and search inside the PDF are unavailable. PDF fetches the latest scoped invoice before generation. |
| Sharing | Device-native share is conditional on browser API availability. Shares a short summary rather than the PDF. WhatsApp is user-initiated and respects shop settings; reminders use live dues. Native handoff, cancellation, transient browser activation across the data refresh and selected recipients need device confirmation. |
| Tamil and English | Labels and text are generated in both languages; recorded party/item names remain as entered. Local Chromium exercises both document languages across all four dimensions. |
| Tax | Ordinary invoice with recorded tax. No statutory e-invoice claim. |

Suggested next visual work is limited to long-line wrapping, stronger totals, clearer current versus issuance labels and consistent grouping of paper/PDF/share. Existing invoice UI and tax logic were left in place. Physical print and native share have not been verified. Beta device matrix should record OS, browser, language, PDF size, printer and driver, actual paper, scaling and whether the physical output clips.

## Business settings

| Setting | Status and actual effect |
| --- | --- |
| Shop name, owner, category | Owner saves to the selected shop. Name is reflected in shared navigation and new snapshots. Category/profile are descriptive. |
| Phone, email and address | Owner edits protected business profile. Optional phone normalizes Indian mobile input; email uses browser field validation. New snapshots can include contacts and address. |
| GSTIN | Optional profile data on a new ordinary invoice. Does not configure statutory billing or verify tax registration. |
| Logo upload/removal and show-logo switch | Owner uploads PNG/JPEG up to 256 KB with dimension checks and sanitization. Dedicated shop logo record. Show-logo affects newly issued invoices, with old snapshots preserved. |
| Invoice numbering, paper and footer | Prefix is restricted to letters, digits and hyphens. A4/A5/58/80 and footer affect newly issued snapshots. Shop preferences are not a per-document output override. |
| English and Tamil | User-level preference via shop screen or Account. Initial unauthenticated selection also exists. It does not translate stored catalog names. |
| Tax-inclusive/exclusive | Shop switch defaults new items. Catalog item and financial-line settings remain available. No retroactive repricing of stock, posted transactions or invoices. |
| Discount | Fixed and percent options live on applicable item/line forms. No verified global billing discount or off-bill policy. |
| Automatic item creation | Unimplemented. Inline catalog creation requires a deliberate save, enters no opening stock and cannot bypass review. |
| Voice preferences | Owner may set enablement, matching and clarification choices when feature is configured. Feature gate, service credentials, permissions and quotas remain separate. No scanning implementation or scan settings were found. |
| WhatsApp and reminders | Shop toggle covers manual invoice WhatsApp sharing and its invoice reminder. The customer-detail reminder is a separate, user-initiated link populated with the current due and customer phone. It has no app confirmation and is independent of the invoice switch. Confirm in beta whether owners expect one setting to govern both. No reminder scheduler, SMS delivery, or messaging-credit setup. |
| Billing preferences | Ordinary invoice settings plus new-item tax default are active. No statutory GST registration workflow, settlement schedule or subscription-management settings. |
| Account and closure | Display name/language save to the user profile. Closure is a durable operator review request with withdrawal. No automatic account or financial-record deletion. |
| Permissions and states | Owner settings writes enforced server-side. Readable settings can be disabled for other roles. Loading, retry, save and failure states exist. Generalized logo/field error and missing contact configuration remain review items. |
