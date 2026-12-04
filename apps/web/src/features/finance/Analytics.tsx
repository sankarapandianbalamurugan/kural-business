import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { FinanceLinks } from "./Reports";
import type { AnalyticsTotals, FinanceService } from "./service";
import { Money, Summary } from "./shared";

const measures = [
  ["sales", "salesTotal"],
  ["purchases", "purchasesTotal"],
  ["collections", "collection"],
  ["supplier_payments", "payment"],
  ["expenses", "expense"],
  ["inflow", "inflow"],
  ["outflow", "outflow"],
  ["reversals", "reversal"],
] as const;

function exportPeriod(totals: AnalyticsTotals, currency: string) {
  const headings = [
    "from",
    "to",
    "currency",
    ...measures.map(([key]) => (key === "reversals" ? key : key + "_paise")),
  ];
  const values = [
    totals.starts,
    totals.ends,
    currency,
    ...measures.map(([key]) => totals[key]),
  ];
  const url = URL.createObjectURL(
    new Blob([headings.join(",") + "\r\n" + values.join(",") + "\r\n"], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "kural-financial-report.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AnalyticsPage({
  service,
  report = false,
}: {
  service: FinanceService;
  report?: boolean;
}) {
  const { label, t } = useFinanceCopy();
  const shop = useBusiness().activeBusiness?.id ?? "";
  const [period, setPeriod] = useState<"today" | "week" | "month" | "custom">(
    "month",
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const invalid = period === "custom" && (!from || !to || from > to);
  const start = period === "custom" && !invalid ? from : "";
  const end = period === "custom" && !invalid ? to : "";
  const load = useCallback(
    async (signal: AbortSignal) => [
      await service.dashboard(shop, start, end, signal),
    ],
    [service, shop, start, end],
  );
  const records = useRecords(load);
  const data = records.rows[0];
  const alerts = useRecords(
    useCallback(
      async (signal: AbortSignal) =>
        report ? [] : [await service.alertCount(shop, signal)],
      [service, shop, report],
    ),
  );
  const totals = !invalid && data ? data.periods[period] : null;
  return (
    <section className="finance-page">
      <h1>{report ? label("reports") : t.home}</h1>
      <RecordsState status={records.status} retry={records.reload} />
      <Card>
        {data && !report && (
          <>
            <Summary
              rows={[
                [
                  `${label("salesTotal")} · ${label("today")}`,
                  <Money value={data.periods.today?.sales ?? "0"} />,
                ],
                [
                  `${label("salesTotal")} · ${label("week")}`,
                  <Money value={data.periods.week?.sales ?? "0"} />,
                ],
                [
                  `${label("salesTotal")} · ${label("month")}`,
                  <Money value={data.periods.month?.sales ?? "0"} />,
                ],
                [label("receivable"), <Money value={data.receivable} />],
                [label("payable"), <Money value={data.payable} />],
              ]}
            />
            <Link to="/finance/reports">{label("reports")}</Link>
            <p>
              <Link to="/finance/report-details?report=alerts">
                {label("stockAlerts")}
                {alerts.status === "ready" ? ` (${alerts.rows[0]})` : ""}
              </Link>
            </p>
          </>
        )}
        <label className="field">
          {label("period")}
          <select
            aria-label={label("period")}
            value={period}
            onChange={(event) => setPeriod(event.target.value as typeof period)}
          >
            {(["today", "week", "month", "custom"] as const).map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <div className="finance-grid">
            <Field
              type="date"
              label={label("from")}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
            <Field
              type="date"
              label={label("to")}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        )}
        {invalid && <p role="alert">{label("badRange")}</p>}
        {data && totals && (
          <>
            <Summary
              rows={measures.map(([key, title]) => [
                label(title),
                key === "reversals" ? (
                  totals[key]
                ) : (
                  <Money value={totals[key]} />
                ),
              ])}
            />
            {report && (
              <Button onClick={() => exportPeriod(totals, data.currency)}>
                {label("exportReport")}
              </Button>
            )}
          </>
        )}
      </Card>
      {report && (
        <Card>
          <div className="access-links">
            <Link to="/finance/report-details">{label("reportDetails")}</Link>
            <Link to="/finance/costing">{label("costing")}</Link>
          </div>
        </Card>
      )}
      {!report && (
        <>
          <FinanceLinks />
          {data && (
            <Card>
              <h2>{label("recent")}</h2>
              {data.recent.length ? (
                <ul className="finance-allocations">
                  {data.recent.map((row) => (
                    <li key={row.id}>
                      <Link to={`/bills/${row.id}`}>
                        KB-{row.posting_number} · {label(row.kind)} ·{" "}
                        {row.business_date}
                      </Link>
                      <Money value={row.total} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{label("noBills")}</p>
              )}
            </Card>
          )}
        </>
      )}
    </section>
  );
}
