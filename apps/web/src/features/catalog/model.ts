import { parsePaise, parseQuantity } from "../../domain/amounts";
import { calculateUnitPrice } from "../../domain/pricing";
import { normalizeIndianMobile } from "../auth/phone";

export type PartyKind = "customer" | "supplier";
export type PartyInput = {
  kind: PartyKind;
  name: string;
  phone: string | null;
};
export type Party = PartyInput & {
  id: string;
  archived: boolean;
  has_transactions: boolean;
};
export type ItemInput = {
  name: string;
  unit: string;
  sale_paise: number;
  purchase_paise: number;
  sale_tax_mode: "inclusive" | "exclusive";
  purchase_tax_mode: "inclusive" | "exclusive";
  sale_tax_basis_points: number;
  purchase_tax_basis_points: number;
  sale_discount_mode: "fixed" | "percent";
  purchase_discount_mode: "fixed" | "percent";
  sale_discount: number;
  purchase_discount: number;
  low_stock_thousandths?: number | null;
};
export type Item = ItemInput & { id: string; has_stock_movements?: boolean };

export const units = [
  "Piece",
  "Bag",
  "Box",
  "Kg",
  "Ton",
  "Meter",
  "Feet",
  "Litre",
  "Bundle",
];
export const sides = ["sale", "purchase"] as const;
export type Side = (typeof sides)[number];

export function readParty(
  kind: PartyKind,
  fields: { get(name: string): unknown },
): PartyInput | null {
  const name = String(fields.get("name") ?? "").trim();
  const mobile = String(fields.get("phone") ?? "").trim();
  const phone = mobile ? normalizeIndianMobile(mobile) : null;
  if (!name || name.length > 120 || (mobile && !phone)) return null;
  return { kind, name, phone };
}

const priceLimit = 1_000_000_000_000n;
function parsePricing(fields: { get(name: string): unknown }, side: Side) {
  const read = (key: string) => String(fields.get(side + key) ?? "").trim();
  const price = parsePaise(read("Price"));
  const tax = parsePaise(read("Tax") || "0");
  const discount = parsePaise(read("Discount") || "0");
  const taxMode = read("TaxMode") || "inclusive";
  const discountMode = read("DiscountMode") || "fixed";
  if (
    price === null ||
    price > priceLimit ||
    tax === null ||
    discount === null ||
    (taxMode !== "inclusive" && taxMode !== "exclusive") ||
    (discountMode !== "fixed" && discountMode !== "percent") ||
    !calculateUnitPrice({
      basePaise: price,
      taxMode,
      taxBasisPoints: tax,
      discount: { mode: discountMode, value: discount },
    })
  )
    return null;
  return {
    price: Number(price),
    tax: Number(tax),
    discount: Number(discount),
    taxMode,
    discountMode,
  } as const;
}

export function readItem(fields: {
  get(name: string): unknown;
}): ItemInput | null {
  const name = String(fields.get("name") ?? "").trim();
  const unit = String(fields.get("unit") ?? "").trim();
  if (!name || name.length > 120 || !unit || unit.length > 30) return null;
  const sale = parsePricing(fields, "sale");
  const purchase = parsePricing(fields, "purchase");
  const field = fields.get("lowStock");
  const threshold =
    field == null || !String(field).trim()
      ? null
      : parseQuantity(String(field));
  if (
    !sale ||
    !purchase ||
    (field != null && String(field).trim() && threshold === null) ||
    (threshold !== null && threshold > 1_000_000_000n)
  )
    return null;
  return {
    name,
    unit,
    sale_paise: sale.price,
    purchase_paise: purchase.price,
    sale_tax_mode: sale.taxMode,
    purchase_tax_mode: purchase.taxMode,
    sale_tax_basis_points: sale.tax,
    purchase_tax_basis_points: purchase.tax,
    sale_discount_mode: sale.discountMode,
    purchase_discount_mode: purchase.discountMode,
    sale_discount: sale.discount,
    purchase_discount: purchase.discount,
    ...(field != null
      ? { low_stock_thousandths: threshold === null ? null : Number(threshold) }
      : {}),
  };
}

export function matches(
  record: { name: string; phone?: string | null },
  query: string,
) {
  const term = query.trim().toLowerCase();
  const digits = term.replace(/[+\s()-]/g, "");
  return (
    record.name.toLowerCase().includes(term) ||
    (Boolean(digits) &&
      /^[0-9]+$/.test(digits) &&
      Boolean(record.phone?.includes(digits)))
  );
}

export function formatMoney(paise: number, locale: "en" | "ta") {
  return new Intl.NumberFormat(locale === "ta" ? "ta-IN" : "en-IN", {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}

export function finalPrice(item: ItemInput, side: Side) {
  const result = calculateUnitPrice({
    basePaise: BigInt(item[`${side}_paise`]),
    taxMode: item[`${side}_tax_mode`],
    taxBasisPoints: BigInt(item[`${side}_tax_basis_points`]),
    discount: {
      mode: item[`${side}_discount_mode`],
      value: BigInt(item[`${side}_discount`]),
    },
  });
  return result ? Number(result.grossPaise) : item[`${side}_paise`];
}
