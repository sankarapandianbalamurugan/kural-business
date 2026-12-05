import { SectionHeader } from "../../components/SectionHeader";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { HomeDashboard } from "./HomeDashboard";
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
  invoices = false,
}: {
  service: FinanceService;
  report?: boolean;
  invoices?: boolean;
}) {
  return report ? (
    <FinancialReports service={service} />
  ) : (
    <HomeDashboard service={service} invoices={invoices} />
  );
}

function FinancialReports({ service }: { service: FinanceService }) {
  const { label } = useFinanceCopy();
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
  const totals = !invalid && data ? data.periods[period] : null;
  return (
    <section className="finance-page analytics-page">
      <SectionHeader title={label("reports")} />
      <RecordsState status={records.status} retry={records.reload} />
      <Card className="analytics-period">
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
            <Button onClick={() => exportPeriod(totals, data.currency)}>
              {label("exportReport")}
            </Button>
          </>
        )}
      </Card>
      <Card>
        <div className="access-links">
          <Link to="/finance/report-details">{label("reportDetails")}</Link>
          <Link to="/finance/costing">{label("costing")}</Link>
        </div>
      </Card>
    </section>
  );
}
