import { useState } from "react";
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
}: {
  service: FinanceService;
  shop: string;
  filters: BillFilters;
  disabled?: boolean;
}) {
  const { locale } = useFinanceCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const title =
    locale === "ta"
      ? "தேர்ந்தெடுத்த பதிவுகளை CSV ஆக ஏற்றுமதி செய்க"
      : "Export matching bills as CSV";
  async function download() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const rows: (string | number | null)[][] = [
        [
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
      const signal = AbortSignal.timeout(45000);
      let before: BillCursor | undefined;
      for (let page = 0; page < 500; page++) {
        const batch = await service.bills(shop, { ...filters, before }, signal);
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
      setError(true);
    } finally {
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
