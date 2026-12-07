import { RecordEmpty } from "../../components/EmptyState";
import { IconSelect } from "../../components/IconSelect";
import { SectionHeader } from "../../components/SectionHeader";
import { useCallback, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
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
import { ActivityCard } from "./ActivityCard";
import { BillActions } from "./BillActions";
import { ExportBills } from "./ExportBills";
import type { BillCursor, FinanceService } from "./service";
import { ActivityHeading, FinancialLines, Money, Summary } from "./shared";

type BillListView = {
  search?: string;
  period?: Period;
  custom?: { from: string; to: string };
};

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
          ) : (bill.kind === "sale" || bill.kind === "purchase") &&
            bill.status === "paid" ? (
            <Money value={0} />
          ) : (
            "—"
          ),
        ],
      ]}
    />
  );
}

export function BillsPage({
  service,
  invoices,
}: {
  service: FinanceService;
  invoices?: boolean;
}) {
  const { label, transactionType, t, locale } = useFinanceCopy();
  const { activeBusiness } = useBusiness();
  const business = activeBusiness?.id ?? "";
  const location = useLocation();
  const navigate = useNavigate();
  const view = (location.state ?? {}) as BillListView;
  const { search = "", period = "all", custom = { from: "", to: "" } } = view;
  function updateView(patch: BillListView) {
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: { ...view, ...patch }, preventScrollReset: true },
    );
  }
  const [params, setParams] = useSearchParams();
  const filter = params.get("type") as TransactionKind;
  const kind = kinds.includes(filter) ? filter : "";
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
      <SectionHeader
        title={label(kind === "expense" ? "expenseHistory" : "bills")}
        actions={
          <ExportBills
            service={service}
            shop={business}
            filters={{ kind, from, to, search }}
            disabled={invalid}
          />
        }
      />
      <div className="bill-filter-row">
        <Search
          value={search}
          change={(search) => updateView({ search })}
          label={label("searchBills")}
          clear={t.close}
        />
        <IconSelect
          icon="filter"
          label={label("type")}
          value={kind}
          active={Boolean(kind)}
          onChange={(value) =>
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                if (value) next.set("type", value);
                else next.delete("type");
                return next;
              },
              { replace: true, state: view },
            )
          }
        >
          <option value="">{label("allTypes")}</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {transactionType(k)}
            </option>
          ))}
        </IconSelect>
        <IconSelect
          icon="calendar"
          label={label("period")}
          value={period}
          active={period !== "all"}
          onChange={(value) => updateView({ period: value as Period })}
        >
          {periods.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </IconSelect>
      </div>
      {period === "custom" && (
        <div className="finance-grid">
          <Field
            label={label("from")}
            type="date"
            value={from}
            onChange={(event) =>
              updateView({ custom: { ...custom, from: event.target.value } })
            }
          />
          <Field
            label={label("to")}
            type="date"
            value={to}
            onChange={(event) =>
              updateView({ custom: { ...custom, to: event.target.value } })
            }
          />
        </div>
      )}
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
                    <ActivityCard row={bill} invoices={invoices} />
                  </li>
                ))}
              </ul>
            ) : (
              <RecordEmpty
                kind={
                  search.trim()
                    ? "search"
                    : kind || period !== "all"
                      ? "filtered"
                      : "bills"
                }
                action={
                  search.trim() ? (
                    <button
                      className="button"
                      onClick={() => updateView({ search: "" })}
                    >
                      {locale === "ta" ? "தேடலை அழி" : "Clear search"}
                    </button>
                  ) : kind || period !== "all" ? (
                    <button
                      className="button"
                      onClick={() => navigate("/bills", { replace: true })}
                    >
                      {locale === "ta" ? "வடிப்பான்களை அழி" : "Clear filters"}
                    </button>
                  ) : activeBusiness?.role === "owner" ||
                    activeBusiness?.role === "manager" ? (
                    <Link
                      className="button primary"
                      to="/transactions/new/sale"
                    >
                      {label("sale")}
                    </Link>
                  ) : undefined
                }
              />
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
      <SectionHeader
        title={label("billDetails")}
        actions={
          data && <BillActions row={data.transaction} invoice={invoices} />
        }
      />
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
          <BillAmounts bill={data.transaction} />
          {invoices && data.transaction.kind === "sale" && (
            <Link className="button" to={`/bills/${id}/invoice`}>
              {label("salesInvoice")}
            </Link>
          )}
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
    </section>
  );
}
