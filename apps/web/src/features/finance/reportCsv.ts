import type { ReportRow } from "./service";

export function exactDecimal(value: string | null, scale: number) {
  if (!value || !/^-?\d+$/.test(value)) return "";
  const n = BigInt(value);
  const digits = (n < 0n ? -n : n).toString().padStart(scale + 1, "0");
  return (
    (n < 0n ? "-" : "") + digits.slice(0, -scale) + "." + digits.slice(-scale)
  );
}

export function safeCsvText(value: string | null) {
  const text = value ?? "";
  const escaped = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text)
    ? "'" + text
    : text;
  return '"' + escaped.replaceAll('"', '""') + '"';
}

export function reportCsv(rows: ReportRow[], mode: string) {
  const headers = [
    "Reference",
    "Business date",
    "Transaction type",
    "Party or item",
    "Unit",
    "Quantity",
    "Total INR",
    "Paid INR (current)",
    "Outstanding INR (current)",
    "Cash movement INR",
    mode === "movement" ? "Stock after movement" : "Status",
    "Tax INR",
    "Discount INR",
  ];
  return (
    "\uFEFF" +
    [
      headers.join(","),
      ...rows.map((row) =>
        [
          safeCsvText(row.reference),
          safeCsvText(row.business_date),
          safeCsvText(row.transaction_type),
          safeCsvText(row.name),
          safeCsvText(row.unit),
          exactDecimal(row.quantity_thousandths, 3),
          exactDecimal(row.total_paise, 2),
          exactDecimal(row.paid_paise, 2),
          exactDecimal(row.outstanding_paise, 2),
          exactDecimal(row.cash_paise, 2),
          mode === "movement"
            ? exactDecimal(row.status, 3)
            : safeCsvText(row.status),
          exactDecimal(row.tax_paise, 2),
          exactDecimal(row.discount_paise, 2),
        ].join(","),
      ),
    ].join("\r\n") +
    "\r\n"
  );
}

export function downloadCsv(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
