import { useLocale } from "../../i18n/locale";
import { ExportBills } from "./ExportBills";
import { SectionHeader } from "../../components/SectionHeader";
import { useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import type { CatalogService } from "../catalog/service";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import type { BillCursor, FinanceService } from "./service";
import { Money, Summary } from "./shared";

export function FinanceLinks() {
  const { label } = useFinanceCopy();
  const links = [
    ["/finance/summary", "shopSummary"],
    ["/finance/inventory", "inventory"],
    ["/finance/ledger", "customerLedger"],
    ["/finance/ledger?side=supplier", "supplierLedger"],
    ["/bills?type=expense", "expenseHistory"],
  ] as const;
  return (
    <Card className="finance-shortcuts">
      <div className="access-links">
        {links.map(([path, key]) => (
          <Link className="button" key={path} to={path}>
            {label(key)}
          </Link>
        ))}
      </div>
    </Card>
  );
}

export function FinanceSummary({ service }: { service: FinanceService }) {
  const { label } = useFinanceCopy();
  const business = useBusiness().activeBusiness?.id ?? "";
  const load = useCallback(
    (signal: AbortSignal) => service.summary(business, signal),
    [business, service],
  );
  const report = useRecords(load);
  const row = report.rows[0];
  return (
    <section className="finance-page">
      <SectionHeader title={label("shopSummary")} />
      <RecordsState status={report.status} retry={report.reload} />
      {row && (
        <Card>
          <Summary
            rows={[
              [label("receivable"), <Money value={row.receivable_paise} />],
              [label("payable"), <Money value={row.payable_paise} />],
              [label("netCash"), <Money value={row.cash_movement_paise} />],
              [label("expense"), <Money value={row.expense_paise} />],
              [label("stockedItems"), row.stocked_items],
            ]}
          />
        </Card>
      )}
      <FinanceLinks />
    </section>
  );
}

function useHistoryCursor(key: string) {
  const [paging, setPaging] = useState<{ key: string; cursors: BillCursor[] }>({
    key: "",
    cursors: [],
  });
  const cursors = paging.key === key ? paging.cursors : [];
  return {
    before: cursors.at(-1),
    hasPrevious: cursors.length > 0,
    previous: () => setPaging({ key, cursors: cursors.slice(0, -1) }),
    next: (row: BillCursor) =>
      setPaging({
        key,
        cursors: [
          ...cursors,
          {
            business_date: row.business_date,
            posting_number: row.posting_number,
          },
        ],
      }),
  };
}

function HistoryControls({
  paging,
  rows,
}: {
  paging: ReturnType<typeof useHistoryCursor>;
  rows: BillCursor[];
}) {
  const { label } = useFinanceCopy();
  if (!paging.hasPrevious && rows.length <= 50) return null;
  return (
    <div className="access-links">
      <button
        className="button"
        disabled={!paging.hasPrevious}
        onClick={paging.previous}
      >
        {label("previousPage")}
      </button>
      <button
        className="button"
        disabled={rows.length <= 50}
        onClick={() => rows[49] && paging.next(rows[49])}
      >
        {label("nextPage")}
      </button>
    </div>
  );
}

export function Inventory({
  service,
  catalog,
}: {
  service: FinanceService;
  catalog: CatalogService;
}) {
  const { transactionType, label } = useFinanceCopy();
  const { locale } = useLocale();
  const business = useBusiness().activeBusiness?.id ?? "";
  const [params, setParams] = useSearchParams();
  const item = params.get("item") ?? "";
  const loadItems = useCallback(
    async (signal: AbortSignal) => {
      const [items, stock] = await Promise.all([
        catalog.listItems(business, signal),
        service.stock(business, signal),
      ]);
      const amounts = new Map(
        stock.map((row) => [row.item_id, row.quantity_thousandths]),
      );
      return items.map((row) => ({
        ...row,
        quantity: amounts.get(row.id) ?? 0,
      }));
    },
    [business, catalog, service],
  );
  const paging = useHistoryCursor(business + ":" + item);
  const before = paging.before;
  const loadHistory = useCallback(
    (signal: AbortSignal) =>
      item
        ? service.stockHistory(business, item, signal, before)
        : Promise.resolve([]),
    [business, item, service, before],
  );
  const items = useRecords(loadItems);
  const history = useRecords(loadHistory);
  const selected = items.rows.find((row) => row.id === item);
  return (
    <section className="finance-page inventory-page">
      <SectionHeader title={label("inventory")} />
      <RecordsState status={items.status} retry={items.reload} />
      {items.status === "ready" &&
        (items.rows.length ? (
          <Card>
            <label className="field">
              {label("item")}
              <select
                aria-label={label("item")}
                value={selected?.id ?? ""}
                onChange={(e) =>
                  setParams(e.target.value ? { item: e.target.value } : {})
                }
              >
                <option value="">{label("all")}</option>
                {items.rows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            <Summary
              rows={(selected ? [selected] : items.rows).map((row) => [
                row.name,
                <Link to={`?item=${row.id}`}>
                  {row.quantity / 1000} {row.unit}
                </Link>,
              ])}
            />
          </Card>
        ) : (
          <Card>
            <p>{label("noHistory")}</p>
          </Card>
        ))}
      {selected && (
        <>
          <h2>{label("stockHistory")}</h2>
          <RecordsState status={history.status} retry={history.reload} />
          {history.status === "ready" &&
            (history.rows.length ? (
              <ul className="finance-bills">
                {history.rows.slice(0, 50).map((row) => (
                  <li key={row.id}>
                    <Card>
                      <Link to={`/bills/${row.id}`}>
                        KB-{row.posting_number} · {transactionType(row.kind)}
                      </Link>
                      <p>{row.business_date}</p>
                      {row.created_at && (
                        <p>
                          {label("postedAt")}:{" "}
                          {new Intl.DateTimeFormat(
                            locale === "ta" ? "ta-IN" : "en-IN",
                            {
                              timeZone: "Asia/Kolkata",
                              dateStyle: "medium",
                              timeStyle: "short",
                            },
                          ).format(new Date(row.created_at))}
                        </p>
                      )}
                      <Summary
                        rows={[
                          [
                            label("previousStock"),
                            `${(row.balance_thousandths - row.delta_thousandths) / 1000} ${selected.unit}`,
                          ],
                          [
                            label(
                              row.delta_thousandths > 0
                                ? "stockIn"
                                : "stockOut",
                            ),
                            `${row.delta_thousandths > 0 ? "+" : ""}${row.delta_thousandths / 1000} ${selected.unit}`,
                          ],
                          [
                            label("updatedStock"),
                            `${row.balance_thousandths / 1000} ${selected.unit}`,
                          ],
                        ]}
                      />
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <Card>
                <p>{label("noHistory")}</p>
              </Card>
            ))}
          {history.status === "ready" && (
            <HistoryControls paging={paging} rows={history.rows} />
          )}
        </>
      )}
    </section>
  );
}

export function PartyLedger({
  service,
  catalog,
  invoices,
}: {
  service: FinanceService;
  catalog: CatalogService;
  invoices?: boolean;
}) {
  const { transactionType, label } = useFinanceCopy();
  const business = useBusiness().activeBusiness?.id ?? "";
  const [params, setParams] = useSearchParams();
  const side = params.get("side") === "supplier" ? "supplier" : "customer";
  const party = params.get("party") ?? "";
  const title = side === "supplier" ? "supplierLedger" : "customerLedger";
  const due = side === "supplier" ? "payable" : "receivable";
  const loadParties = useCallback(
    async (signal: AbortSignal) => {
      const [parties, balances] = await Promise.all([
        catalog.listParties(business, signal),
        service.balances(business, signal),
      ]);
      const amounts = new Map(balances.map((row) => [row.party_id, row]));
      return parties
        .filter((row) => row.kind === side)
        .map((row) => ({ ...row, balance: amounts.get(row.id) }));
    },
    [business, catalog, service, side],
  );
  const paging = useHistoryCursor(business + ":" + party);
  const before = paging.before;
  const loadHistory = useCallback(
    (signal: AbortSignal) =>
      party
        ? service.ledger(business, party, signal, before)
        : Promise.resolve([]),
    [business, party, service, before],
  );
  const parties = useRecords(loadParties);
  const history = useRecords(loadHistory);
  const selected = parties.rows.find((row) => row.id === party);
  return (
    <section className="finance-page">
      <SectionHeader
        title={label(title)}
        actions={
          selected && (
            <ExportBills
              service={service}
              ledger
              shop={business}
              filters={{ from: "", to: "", kind: "", party: selected.id }}
            />
          )
        }
      />
      <div className="access-links">
        <Link className="button" to="/finance/ledger">
          {label("customer")}
        </Link>
        <Link className="button" to="/finance/ledger?side=supplier">
          {label("supplier")}
        </Link>
      </div>
      <RecordsState status={parties.status} retry={parties.reload} />
      {parties.status === "ready" &&
        (parties.rows.length ? (
          <Card>
            <label className="field">
              {label("party")}
              <select
                aria-label={label("party")}
                value={selected?.id ?? ""}
                onChange={(e) =>
                  setParams(
                    e.target.value ? { side, party: e.target.value } : { side },
                  )
                }
              >
                <option value="">{label("all")}</option>
                {parties.rows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <Summary
                rows={[
                  [
                    label(due),
                    <Money value={selected.balance?.due_paise ?? 0} />,
                  ],
                  [
                    label("advanceBalance"),
                    <Money value={selected.balance?.advance_paise ?? 0} />,
                  ],
                ]}
              />
            ) : (
              <Summary
                rows={parties.rows.map((row) => [
                  row.name,
                  <Link to={`?side=${side}&party=${row.id}`}>
                    <Money value={row.balance?.due_paise ?? 0} />
                  </Link>,
                ])}
              />
            )}
          </Card>
        ) : (
          <Card>
            <p>{label("noHistory")}</p>
          </Card>
        ))}
      {selected && (
        <>
          <RecordsState status={history.status} retry={history.reload} />
          {history.status === "ready" &&
            (history.rows.length ? (
              <ul className="finance-bills">
                {history.rows.slice(0, 50).map((row) => (
                  <li key={row.id}>
                    <Card>
                      <Link to={`/bills/${row.id}`}>
                        KB-{row.posting_number} · {transactionType(row.kind)}
                      </Link>
                      <p>{row.business_date}</p>
                      {invoices &&
                        side === "customer" &&
                        row.kind === "sale" && (
                          <Link to={`/bills/${row.id}/invoice`}>
                            {label("salesInvoice")}
                          </Link>
                        )}
                      <Summary
                        rows={[
                          [
                            label("movement"),
                            <Money value={row.due_delta_paise} />,
                          ],
                          [label(due), <Money value={row.due_paise} />],
                          [
                            label("advanceMovement"),
                            <Money value={row.advance_delta_paise} />,
                          ],
                          [
                            label("advanceBalance"),
                            <Money value={row.advance_paise} />,
                          ],
                        ]}
                      />
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <Card>
                <p>{label("noHistory")}</p>
              </Card>
            ))}
          {history.status === "ready" && (
            <HistoryControls paging={paging} rows={history.rows} />
          )}
        </>
      )}
    </section>
  );
}
