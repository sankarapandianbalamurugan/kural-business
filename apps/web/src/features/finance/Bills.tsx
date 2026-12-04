import { useCallback, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState, Search } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import {
  businessDate,
  dateRange,
  periods,
  type Activity,
  type Period,
  type TransactionKind,
} from "./model";
import type { BillCursor, FinanceService } from "./service";
import {
  ActivityHeading,
  BillsLink,
  FinancialLines,
  Money,
  Summary,
} from "./shared";

const kinds: TransactionKind[] = [
  "sale",
  "purchase",
  "collection",
  "payment",
  "opening_balance",
  "opening_stock",
  "apply_advance",
  "expense",
  "reversal",
];

function BillAmounts({ bill }: { bill: Activity }) {
  const { label } = useFinanceCopy();
  return (
    <Summary
      rows={[
        [label("total"), <Money value={bill.total_paise} />],
        [label("paidAmount"), <Money value={bill.paid_paise} />],
        [
          label("pending"),
          bill.outstanding_paise !== null ? (
            <Money value={bill.outstanding_paise} />
          ) : bill.kind === "sale" && bill.status === "paid" ? (
            <Money value={0} />
          ) : (
            "—"
          ),
        ],
      ]}
    />
  );
}

export function BillsPage({ service }: { service: FinanceService }) {
  const { label, t } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const business = activeBusiness?.id ?? "";
  const [search, setSearch] = useState("");
  const [params, setParams] = useSearchParams();
  const filter = params.get("type") as TransactionKind;
  const kind = kinds.includes(filter) ? filter : "";
  const [period, setPeriod] = useState<Period>("all");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const today = businessDate(
    new Date(),
    activeBusiness?.timezone ?? "Asia/Kolkata",
  );
  const { from, to } = period === "custom" ? custom : dateRange(period, today);
  const invalid = period === "custom" && (!from || !to || from > to);
  const filterKey = JSON.stringify([business, kind, from, to, search]);
  const [paging, setPaging] = useState<{ key: string; cursors: BillCursor[] }>({
    key: "",
    cursors: [],
  });
  const cursors = paging.key === filterKey ? paging.cursors : [];
  const before = cursors.at(-1);
  const load = useCallback(
    (signal: AbortSignal) =>
      invalid
        ? Promise.resolve([])
        : service.bills(business, { kind, from, to, search, before }, signal),
    [business, kind, from, to, search, before, invalid, service],
  );
  const records = useRecords(load);
  const bills = records.rows.slice(0, 50);
  const last = bills.at(-1);
  return (
    <section className="finance-page bills-page">
      <h1>{label(kind === "expense" ? "expenseHistory" : "bills")}</h1>
      <Search
        value={search}
        change={setSearch}
        label={label("searchBills")}
        clear={t.close}
      />
      <Card className="bill-filters">
        <div className="finance-grid">
          <label className="field">
            {label("type")}
            <select
              aria-label={label("type")}
              value={kind}
              onChange={(e) =>
                setParams(e.target.value ? { type: e.target.value } : {})
              }
            >
              <option value="">{label("allTypes")}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {label("period")}
            <select
              aria-label={label("period")}
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
            >
              {periods.map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {period === "custom" && (
          <div className="finance-grid">
            <Field
              label={label("from")}
              type="date"
              value={from}
              onChange={(e) => setCustom({ ...custom, from: e.target.value })}
            />
            <Field
              label={label("to")}
              type="date"
              value={to}
              onChange={(e) => setCustom({ ...custom, to: e.target.value })}
            />
          </div>
        )}
      </Card>
      {invalid ? (
        <p role="alert">{label("badRange")}</p>
      ) : (
        <>
          <RecordsState status={records.status} retry={records.reload} />
          {records.status === "ready" &&
            (bills.length ? (
              <ul className="finance-bills">
                {bills.map((bill) => (
                  <li key={bill.id}>
                    <Card className="bill-record">
                      <div className="finance-bill-heading">
                        <Link to={`/bills/${bill.id}`}>
                          <strong>
                            {bill.party_name ??
                              (bill.kind === "sale"
                                ? label("walkInLabel")
                                : label(bill.kind))}
                          </strong>
                          <span className="reference-bill-meta">
                            <span
                              className="reference-bill-kind"
                              data-kind={bill.kind}
                            >
                              {label(bill.kind)}
                            </span>
                            <span>KB-{bill.posting_number}</span>
                          </span>
                          <time dateTime={bill.business_date}>
                            {bill.business_date}
                          </time>
                        </Link>
                        <span
                          className={`finance-tag finance-tag--${bill.status}`}
                        >
                          {label(bill.status)}
                        </span>
                      </div>
                      <BillAmounts bill={bill} />
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <Card>
                <p>{label("noBills")}</p>
              </Card>
            ))}
          {records.status === "ready" &&
            (cursors.length > 0 || records.rows.length > 50) && (
              <div className="access-links">
                <button
                  className="button"
                  disabled={!cursors.length}
                  onClick={() =>
                    setPaging({ key: filterKey, cursors: cursors.slice(0, -1) })
                  }
                >
                  {label("previousPage")}
                </button>
                <button
                  className="button"
                  disabled={records.rows.length <= 50 || !last}
                  onClick={() =>
                    last &&
                    setPaging({
                      key: filterKey,
                      cursors: [
                        ...cursors,
                        {
                          business_date: last.business_date,
                          posting_number: last.posting_number,
                        },
                      ],
                    })
                  }
                >
                  {label("nextPage")}
                </button>
              </div>
            )}
        </>
      )}
    </section>
  );
}

export function BillDetails({
  service,
  invoices,
}: {
  service: FinanceService;
  invoices?: boolean;
}) {
  const { label } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const canReverse =
    activeBusiness?.role === "owner" || activeBusiness?.role === "manager";
  const business = activeBusiness?.id ?? "";
  const { id = "" } = useParams();
  const load = useCallback(
    async (signal: AbortSignal) => [await service.detail(business, id, signal)],
    [business, id, service],
  );
  const records = useRecords(load);
  const data = records.rows[0];
  return (
    <section className="finance-page bills-page">
      <h1>{label("billDetails")}</h1>
      <RecordsState status={records.status} retry={records.reload} />
      {records.status === "ready" && data && (
        <Card>
          <div className="finance-bill-heading">
            <div>
              <ActivityHeading row={data.transaction} />
            </div>
            <span
              className={`finance-tag finance-tag--${data.transaction.status}`}
            >
              {label(data.transaction.status)}
            </span>
          </div>
          {invoices && data.transaction.kind === "sale" && (
            <Link className="button" to={`/bills/${id}/invoice`}>
              {label("salesInvoice")}
            </Link>
          )}
          <BillAmounts bill={data.transaction} />
          <Summary
            rows={[
              [
                label("method"),
                data.transaction.payment_method
                  ? label(
                      data.transaction.payment_method as
                        "cash" | "upi" | "bank" | "card" | "other",
                    )
                  : "—",
              ],
              [
                label("netCash"),
                <Money value={data.transaction.cash_delta_paise} />,
              ],
            ]}
          />
          {data.transaction.expense_category && (
            <p>
              {label("expenseCategory")}:{" "}
              {label(data.transaction.expense_category)}
            </p>
          )}
          {data.transaction.note && (
            <p>
              {label("note")}: {data.transaction.note}
            </p>
          )}
          <FinancialLines lines={data.lines} />
          {data.allocations.length > 0 && (
            <>
              <h2>{label("allocation")}</h2>
              <ul className="finance-allocations">
                {data.allocations.map((a) => (
                  <li key={a.bill_id}>
                    <Link to={`/bills/${a.bill_id}`}>
                      {label("billDetails")}
                    </Link>
                    <Money value={a.delta_paise} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {data.transaction.reversed_by && (
            <Link
              className="button"
              to={`/bills/${data.transaction.reversed_by}`}
            >
              {label("reversal")}
            </Link>
          )}
          {canReverse &&
            !data.transaction.reversed_by &&
            !data.transaction.reverses_id && (
              <Link
                className="button"
                to={`/transactions/new/reversal?original=${data.transaction.id}`}
              >
                {label("reverse")}
              </Link>
            )}
          {data.transaction.reverses_id && (
            <Link to={`/bills/${data.transaction.reverses_id}`}>
              {label("viewBill")}
            </Link>
          )}
        </Card>
      )}
      <BillsLink />
    </section>
  );
}
