import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui";
import { Icon } from "../../components/Icon";
import { downloadCsv } from "../catalog/csv";
import { useFinanceCopy } from "./copy";
import type { BillCursor, BillFilters, FinanceService } from "./service";

export function ExportBills({
  service,
  shop,
  filters,
  disabled = false,
  ledger = false,
}: {
  service: FinanceService;
  shop: string;
  filters: BillFilters;
  disabled?: boolean;
  ledger?: boolean;
}) {
  const { locale } = useFinanceCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), [shop]);
  const title = ledger
    ? locale === "ta"
      ? "பேரேட்டை CSV ஆக ஏற்றுமதி செய்க"
      : "Export party ledger as CSV"
    : locale === "ta"
      ? "தேர்ந்தெடுத்த பதிவுகளை CSV ஆக ஏற்றுமதி செய்க"
      : "Export matching bills as CSV";
  async function download() {
    if (request.current || (ledger && !filters.party)) return;
    const controller = new AbortController();
    request.current = controller;
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(45000),
    ]);
    setBusy(true);
    setError(false);
    try {
      const rows: (string | number | null)[][] = [
        ledger
          ? [
              "Reference",
              "Type",
              "Business date",
              "Due change paise",
              "Advance change paise",
              "Due paise",
              "Advance paise",
            ]
          : [
              "Reference",
              "Type",
              "Party",
              "Business date",
              "Total paise",
              "Paid paise",
              "Outstanding paise",
              "Status",
            ],
      ];
      let before: BillCursor | undefined;
      for (let page = 0; page < 500; page++) {
        if (ledger && filters.party) {
          const batch = await service.ledger(
            shop,
            filters.party,
            signal,
            before,
          );
          signal.throwIfAborted();
          for (const row of batch.slice(0, 50))
            rows.push([
              `KB-${row.posting_number}`,
              row.kind,
              row.business_date,
              row.due_delta_paise,
              row.advance_delta_paise,
              row.due_paise,
              row.advance_paise,
            ]);
          if (batch.length <= 50) {
            downloadCsv("ledger.csv", rows);
            return;
          }
          before = batch[49];
          continue;
        }
        const batch = await service.bills(shop, { ...filters, before }, signal);
        signal.throwIfAborted();
        for (const row of batch.slice(0, 50))
          rows.push([
            `KB-${row.posting_number}`,
            row.kind,
            row.party_name,
            row.business_date,
            row.total_paise,
            row.paid_paise,
            row.outstanding_paise,
            row.status,
          ]);
        if (batch.length <= 50) {
          downloadCsv("bills.csv", rows);
          return;
        }
        before = batch[49];
      }
      setError(true);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  return (
    <div>
      <Button
        aria-label={title}
        title={title}
        disabled={busy || disabled}
        onClick={() => void download()}
      >
        <Icon name="export" />
      </Button>
      {error && (
        <p role="alert">
          {locale === "ta"
            ? "ஏற்றுமதி தோல்வியடைந்தது. தேடலைக் குறைத்து மீண்டும் முயற்சிக்கவும்."
            : "Export failed. Try again with narrower filters."}
        </p>
      )}
    </div>
  );
}
