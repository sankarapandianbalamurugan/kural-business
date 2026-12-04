# Design system and component inventory

Audited against `styles/tokens.css`, `styles/app.css`, `components` and feature views. Values describe the current implementation.

| Area | Existing system |
| --- | --- |
| Palette | Lime `#b8ef80`, active lime `#a3e85b`, sage `#d5e5c9`, background `#edf2f5`, white surface, ink `#171c18`, muted `#59635e`, border `#e1e7e4`, dock `#222720`. Success `#28643d`, warning `#85540d`, error `#a83232`, info `#315c83`, disabled `#87918b`. |
| Typography | Manrope → Noto Sans Tamil → system-ui → sans-serif. Workspace headlines, compact card labels, input labels, small dock text. Invoice print/PDF styling follows its own layout and Tamil rendering requirements. |
| Spacing and shape | Token scale 4, 8, 12, 16, 20, 24 and 32 px. Standard card radius 22 px, field radius 16 px, shadow `0 4px 20px #24392b0a`. |
| Icons and buttons | Shared inline SVG `Icon`; shared `Button` with variants; route-local plain/icon actions, links and disclosure menus. Preserve accessible labels for unaccompanied icons. |
| Inputs and selects | `Field` for labels and controls; native inputs, select, textarea, date/number/file controls and checkboxes. `Search` for catalog; feature-specific financial pickers and repeated line editor. |
| Cards and statuses | `Card`, records-state and finance summary components. Status pills/badges label activity states and warnings; text accompanies color for critical outcomes. |
| Tabs, lists and tables | Customer/supplier and archive controls, financial filters, record cards and report tables. Long financial labels, narrow table widths and CSV/print output have different needs. |
| Navigation and FAB | Workspace shop header, locale action, five-link bottom dock and floating transaction button. Quick actions grouped in the dialog. Safe-area behavior for the dock/FAB belongs with the shell. |
| Dialog and sheet | Native `Dialog` for the shell menu, centered or sheet positioning, backdrop and close action. Other confirmations may be inline or route-based according to feature. Retain keyboard focus, escape/cancel and clear outcomes. |
| Forms | Shared fields and buttons paired with custom transaction, catalog, account and settings forms. Financial review is an explicit view. Stock import has an intermediate row preview. Busy and error states must remain associated with the submit action. |
| Breakpoints | Mobile first. At 760 px the workspace/header max out at 680 px, workspace horizontal padding becomes 28 px and dock maxes out at 520 px. At 350 px the main/dock/cards compact. A separate 370 px rule adjusts narrow form layout. Shared dialog max width 520 px. Reduced-motion and print media rules are separate. |

## Review findings to resolve by screen direction

- Cards and controls mix tokenized and literal measurements; inspect their computed spacing before deciding what to unify.
- The desktop workspace is deliberately narrow. Report tables and their mobile representation deserve a paired review instead of assuming available desktop width grows with screen width.
- Inline form confirmations, route-level review and a native quick-action dialog have different focus and back behavior. Review each before considering a common pattern.
- Check Tamil line height and labels at 320–370 px, localized currency and unit strings, text enlargement, keyboard focus, and the space between content, FAB and dock.
- Compare the PDF, browser print and native share experience separately from the interactive invoice. PDF visual output, selectable text, and physical print are separate constraints.
