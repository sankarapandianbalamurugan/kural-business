import { RecordEmpty } from "../../components/EmptyState";
import { SectionHeader } from "../../components/SectionHeader";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import type { CatalogService } from "../catalog/service";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { dateRange, type Period } from "./model";
import { downloadCsv, exactDecimal, reportCsv } from "./reportCsv";
import type { FinanceService, ReportFilters } from "./service";
import { Money, Summary } from "./shared";

const modes = {
  sale: "salesTotal",
  purchase: "purchasesTotal",
  collection: "collection",
  payment: "payment",
  expense: "expense",
  receivable: "receivable",
  payable: "payable",
  cash: "netCash",
  cash_in: "inflow",
  cash_out: "outflow",
  stock: "inventory",
  movement: "stockHistory",
  reversal: "reversal",
  alerts: "stockAlerts",
} as const;
const transactionTypes = [
  "sale",
  "purchase",
  "collection",
  "payment",
  "expense",
  "opening_balance",
  "opening_stock",
  "reversal",
  "apply_advance",
] as const;

export function DetailedReports({
  service,
  catalog,
}: {
  service: FinanceService;
  catalog: CatalogService;
}) {
  const { label, t } = useFinanceCopy();
  const business = useBusiness().activeBusiness?.id ?? "";
  const [params, setParams] = useSearchParams();
  const requested = params.get("report") ?? "";
  const mode = Object.hasOwn(modes, requested)
    ? (requested as keyof typeof modes)
    : "sale";
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [party, setParty] = useState("");
  const [item, setItem] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState<
    "exportReady" | "exportEmpty" | "exportLarge" | "exportError" | null
  >(null);
  const [exporting, setExporting] = useState(false);
  const activeExport = useRef<AbortController | null>(null);
  useEffect(() => () => activeExport.current?.abort(), []);
  const dated = !["stock", "alerts", "receivable", "payable"].includes(mode);
  const chooseParty = !["stock", "alerts", "movement"].includes(mode);
  const chooseItem = [
    "stock",
    "alerts",
    "movement",
    "sale",
    "purchase",
    "reversal",
  ].includes(mode);
  const options = useRecords(
    useCallback(
      async (signal: AbortSignal) => {
        const [parties, items, report] = await Promise.all([
          catalog.listParties(business, signal),
          catalog.listItems(business, signal),
          service.dashboard(business, "", "", signal),
        ]);
        return [{ parties, items, today: report.today }];
      },
      [business, catalog, service],
    ),
  );
  const today = options.rows[0]?.today;
  const range =
    !dated || !today
      ? { from: "", to: "" }
      : period === "custom"
        ? { from, to }
        : dateRange(period, today);
  const invalid = dated && period === "custom" && (!from || !to || from > to);
  const filters = useMemo<ReportFilters>(
    () => ({
      p_business: business,
      p_report: mode,
      p_from: range.from || null,
      p_to: range.to || null,
      p_party: chooseParty && party ? party : null,
      p_item: chooseItem && item ? item : null,
      p_kind: dated && kind ? kind : null,
    }),
    [
      business,
      mode,
      range.from,
      range.to,
      chooseParty,
      party,
      chooseItem,
      item,
      dated,
      kind,
    ],
  );
  const records = useRecords(
    useCallback(
      (signal: AbortSignal) =>
        invalid || !today
          ? Promise.resolve([])
          : service.reportRows(filters, page * 50, signal),
      [filters, invalid, page, service, today],
    ),
  );
  const reset = () => {
    setPage(0);
    setNotice(null);
  };
  async function download() {
    if (activeExport.current) return;
    const controller = new AbortController();
    activeExport.current = controller;
    setExporting(true);
    setNotice(null);
    try {
      const result = await service.exportReport(filters, controller.signal);
      if (controller.signal.aborted) return;
      if (result.too_large) return setNotice("exportLarge");
      if (!result.rows?.length) return setNotice("exportEmpty");
      downloadCsv(`kural-${mode}.csv`, reportCsv(result.rows, mode));
      setNotice("exportReady");
    } catch {
      if (!controller.signal.aborted) setNotice("exportError");
    } finally {
      activeExport.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  }
  const parties =
    options.rows[0]?.parties.filter((row) =>
      mode === "sale" || mode === "collection" || mode === "receivable"
        ? row.kind === "customer"
        : mode === "purchase" || mode === "payment" || mode === "payable"
          ? row.kind === "supplier"
          : true,
    ) ?? [];
  const items = options.rows[0]?.items ?? [];
  return (
    <section className="finance-page detailed-reports">
      <SectionHeader title={label("reportDetails")} />
      <RecordsState status={options.status} retry={options.reload} />
      <Card>
        <fieldset disabled={exporting}>
          <label className="field">
            {label("reportDetails")}
            <select
              aria-label={label("reportDetails")}
              value={mode}
              onChange={(e) => {
                setParty("");
                setItem("");
                setKind("");
                reset();
                setParams({ report: e.target.value });
              }}
            >
              {Object.entries(modes).map(([key, title]) => (
                <option key={key} value={key}>
                  {label(title)}
                </option>
              ))}
            </select>
          </label>
          {dated && (
            <label className="field">
              {label("period")}
              <select
                aria-label={label("period")}
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value as Period);
                  reset();
                }}
              >
                {(
                  [
                    "all",
                    "today",
                    "week",
                    "month",
                    "lastMonth",
                    "custom",
                  ] as const
                ).map((value) => (
                  <option key={value} value={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {dated && period === "custom" && (
            <div className="finance-grid">
              <Field
                type="date"
                label={label("from")}
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  reset();
                }}
              />
              <Field
                type="date"
                label={label("to")}
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  reset();
                }}
              />
            </div>
          )}
          {chooseParty && (
            <label className="field">
              {label("party")}
              <select
                aria-label={label("party")}
                value={party}
                onChange={(e) => {
                  setParty(e.target.value);
                  reset();
                }}
              >
                <option value="">{label("all")}</option>
                {parties.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {chooseItem && (
            <label className="field">
              {label("item")}
              <select
                aria-label={label("item")}
                value={item}
                onChange={(e) => {
                  setItem(e.target.value);
                  reset();
                }}
              >
                <option value="">{label("all")}</option>
                {items.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {dated && (
            <label className="field">
              {label("type")}
              <select
                aria-label={label("type")}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  reset();
                }}
              >
                <option value="">{label("all")}</option>
                {transactionTypes.map((value) => (
                  <option key={value} value={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button onClick={() => void download()} disabled={invalid || !today}>
            {label("exportReport")}
          </Button>
        </fieldset>
        {exporting && <p role="status">{t.working}</p>}
        {notice && <p role="status">{label(notice)}</p>}
        {invalid && <p role="alert">{label("badRange")}</p>}
      </Card>
      {today && !invalid && (
        <>
          <RecordsState status={records.status} retry={records.reload} />
          {records.status === "ready" &&
            (records.rows.length ? (
              <ul className="finance-bills">
                {records.rows.slice(0, 50).map((row, index) => (
                  <li key={index}>
                    <Card>
                      {row.transaction_type && (
                        <p>
                          {label(
                            transactionTypes.find(
                              (kind) => kind === row.transaction_type,
                            ) ?? "party",
                          )}
                        </p>
                      )}
                      <strong>
                        {[row.reference, row.name, row.business_date]
                          .filter(Boolean)
                          .join(" · ")}
                      </strong>
                      {row.status === "low" || row.status === "out" ? (
                        <p>{label(row.status)}</p>
                      ) : null}
                      {(mode === "stock" || mode === "alerts") &&
                        items.some((option) => option.name === row.name) && (
                          <p>
                            <Link
                              to={`/items?item=${items.find((option) => option.name === row.name)?.id}`}
                            >
                              {t.items}
                            </Link>
                          </p>
                        )}
                      <Summary
                        rows={[
                          ...(mode === "movement" && row.status
                            ? [
                                [
                                  label("availableStock"),
                                  `${exactDecimal(row.status, 3)} ${row.unit ?? ""}`,
                                ] as [string, string],
                              ]
                            : []),

                          ...(row.quantity_thousandths != null
                            ? [
                                [
                                  label("quantity"),
                                  `${exactDecimal(row.quantity_thousandths, 3)} ${row.unit ?? ""}`,
                                ] as const,
                              ]
                            : []),
                          ...(
                            [
                              [label("total"), row.total_paise],
                              [label("paidAmount"), row.paid_paise],
                              [label("pending"), row.outstanding_paise],
                              [label("netCash"), row.cash_paise],
                              [label("tax"), row.tax_paise],
                              [label("discount"), row.discount_paise],
                            ] as const
                          ).flatMap(([title, value]) =>
                            value == null
                              ? []
                              : [
                                  [title, <Money value={value} />] as [
                                    string,
                                    React.ReactNode,
                                  ],
                                ],
                          ),
                        ].map(([title, value]) => [title, value])}
                      />
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <RecordEmpty kind="filtered" />
            ))}
          {records.status === "ready" &&
            (page > 0 || records.rows.length > 50) && (
              <div className="access-links">
                <Button disabled={page === 0} onClick={() => setPage(page - 1)}>
                  {label("previousPage")}
                </Button>
                <Button
                  disabled={records.rows.length <= 50}
                  onClick={() => setPage(page + 1)}
                >
                  {label("nextPage")}
                </Button>
              </div>
            )}
        </>
      )}
    </section>
  );
}
