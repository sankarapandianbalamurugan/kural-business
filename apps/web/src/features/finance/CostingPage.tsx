import { SectionHeader } from "../../components/SectionHeader";
import { useState, useCallback } from "react";
import { Button, Card, Field } from "../../components/ui";
import { useBusiness } from "../businesses/context";
import { RecordsState } from "../catalog/shared";
import { useRecords } from "../catalog/useRecords";
import { useFinanceCopy } from "./copy";
import { dateRange, type Period } from "./model";
import type { FinanceService } from "./service";
import { downloadCsv, exactDecimal, safeCsvText } from "./reportCsv";
import { Money, Summary } from "./shared";

export function CostingPage({ service }: { service: FinanceService }) {
  const { label } = useFinanceCopy();
  const business = useBusiness().activeBusiness?.id ?? "";
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const today = useRecords(
    useCallback(
      async (signal: AbortSignal) => [
        (await service.dashboard(business, "", "", signal)).today,
      ],
      [business, service],
    ),
  );
  const range =
    period === "custom"
      ? { from, to }
      : today.rows[0]
        ? dateRange(period, today.rows[0])
        : { from: "", to: "" };
  const invalid = !range.from || !range.to || range.from > range.to;
  const records = useRecords(
    useCallback(
      async (signal: AbortSignal) =>
        invalid
          ? []
          : [await service.costReport(business, range.from, range.to, signal)],
      [business, invalid, range.from, range.to, service],
    ),
  );
  const data = records.rows[0];
  return (
    <section className="finance-page costing-page">
      <SectionHeader title={label("costing")} />
      <RecordsState status={today.status} retry={today.reload} />
      <Card>
        <label className="field">
          {label("period")}
          <select
            aria-label={label("period")}
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            {(["today", "week", "month", "lastMonth", "custom"] as const).map(
              (option) => (
                <option key={option} value={option}>
                  {label(option)}
                </option>
              ),
            )}
          </select>
        </label>
        {period === "custom" && (
          <div className="finance-grid">
            <Field
              type="date"
              label={label("from")}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Field
              type="date"
              label={label("to")}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        )}
        {period === "custom" && invalid && (
          <p role="alert">{label("badRange")}</p>
        )}
        {!invalid && (
          <RecordsState status={records.status} retry={records.reload} />
        )}
        {data && (
          <>
            <Summary
              rows={[
                [
                  label("salesCoverage"),
                  `${data.covered_count} / ${data.sales_count}`,
                ],
                [label("netRevenue"), <Money value={data.revenue_paise} />],
                [
                  label("coveredCosts"),
                  <Money value={data.covered_cogs_paise} />,
                ],
                [
                  label("grossProfit"),
                  data.gross_profit_paise == null ? (
                    label("unavailableCost")
                  ) : (
                    <Money value={data.gross_profit_paise} />
                  ),
                ],
                [
                  label("inventoryValue"),
                  data.inventory_paise == null ? (
                    label("unavailableCost")
                  ) : (
                    <Money value={data.inventory_paise} />
                  ),
                ],
                [label("unknownItems"), data.unknown_items],
                [label("costExceptions"), data.cost_exceptions],
              ]}
            />
            <Button
              onClick={() =>
                downloadCsv(
                  "kural-costing.csv",
                  "\uFEFF" +
                    [
                      "From,To,Net sales excluding tax INR,Covered COGS INR,Gross profit INR,Inventory INR,Covered sales,Total sales,Unknown stock items,Cost exceptions,Missing bill references (first 50)",
                      [
                        range.from,
                        range.to,
                        exactDecimal(data.revenue_paise, 2),
                        exactDecimal(data.covered_cogs_paise, 2),
                        exactDecimal(data.gross_profit_paise, 2),
                        exactDecimal(data.inventory_paise, 2),
                        data.covered_count,
                        data.sales_count,
                        data.unknown_items,
                        data.cost_exceptions,
                        safeCsvText(data.uncovered_references.join(", ")),
                      ].join(","),
                    ].join("\r\n") +
                    "\r\n",
                )
              }
            >
              {label("exportReport")}
            </Button>
            {data.uncovered_references.length > 0 && (
              <p>
                {label("unknownBills")}: {data.uncovered_references.join(", ")}
              </p>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
