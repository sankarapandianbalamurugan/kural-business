import { readItem, type ItemInput } from "./model";

export const itemColumns = [
  "name",
  "unit",
  "salePrice",
  "purchasePrice",
  "saleTaxMode",
  "purchaseTaxMode",
  "saleTax",
  "purchaseTax",
  "saleDiscountMode",
  "purchaseDiscountMode",
  "saleDiscount",
  "purchaseDiscount",
  "lowStock",
] as const;

export function parseCsv(source: string) {
  const input = source.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/y;
  while (cell.lastIndex < input.length) {
    const match = cell.exec(input);
    if (!match || !match[0]) throw new Error("Invalid CSV");
    row.push(
      match[1] !== undefined ? match[1].replaceAll('""', '"') : match[2],
    );
    if (match[3] !== ",") {
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else if (cell.lastIndex === input.length) {
      rows.push([...row, ""]);
    }
  }
  return rows;
}

export function toCsv(rows: readonly (readonly (string | number | null)[])[]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((raw) => {
            const value = String(raw ?? "");
            const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)
              ? "'" + value
              : value;
            return '"' + safe.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}

export function inspectItemCsv(
  source: string,
  existingNames: string[],
): {
  items: ItemInput[];
  issues: { row: number; reason: "columns" | "fields" | "duplicate" }[];
} {
  const [headers, ...rows] = parseCsv(source);
  if (
    !headers ||
    headers.length !== new Set(headers).size ||
    !itemColumns.slice(0, 4).every((key) => headers.includes(key)) ||
    headers.some((key) => !(itemColumns as readonly string[]).includes(key)) ||
    rows.length === 0 ||
    rows.length > 500
  )
    throw new Error("Invalid CSV headers or row count");
  const names = new Set(existingNames.map((name) => name.toLowerCase()));
  const items: ItemInput[] = [];
  const issues: { row: number; reason: "columns" | "fields" | "duplicate" }[] =
    [];
  rows.forEach((row, index) => {
    if (row.length !== headers.length) {
      issues.push({ row: index + 2, reason: "columns" });
      return;
    }
    const fields = new Map(headers.map((key, i) => [key, row[i]]));
    if (!fields.get("lowStock")?.trim()) fields.delete("lowStock");
    const item = readItem(fields);
    if (!item) {
      issues.push({ row: index + 2, reason: "fields" });
      return;
    }
    if (names.has(item.name.toLowerCase())) {
      issues.push({ row: index + 2, reason: "duplicate" });
      return;
    }
    names.add(item.name.toLowerCase());
    items.push(item);
  });
  return { items, issues };
}

export function readItemCsv(
  source: string,
  existingNames: string[],
): ItemInput[] {
  const { items, issues } = inspectItemCsv(source, existingNames);
  if (issues.length) throw new Error("Invalid or duplicate item");
  return items;
}
export function itemCsvRow(item: ItemInput) {
  return [
    item.name,
    item.unit,
    item.sale_paise / 100,
    item.purchase_paise / 100,
    item.sale_tax_mode,
    item.purchase_tax_mode,
    item.sale_tax_basis_points / 100,
    item.purchase_tax_basis_points / 100,
    item.sale_discount_mode,
    item.purchase_discount_mode,
    item.sale_discount / 100,
    item.purchase_discount / 100,
    item.low_stock_thousandths == null
      ? null
      : item.low_stock_thousandths / 1000,
  ];
}

export function downloadCsv(
  name: string,
  rows: readonly (readonly (string | number | null)[])[],
) {
  const url = URL.createObjectURL(
    new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
