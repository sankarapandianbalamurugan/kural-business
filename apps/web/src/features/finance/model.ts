import { parsePaise, parseQuantity } from "../../domain/amounts";
import type { Item } from "../catalog/model";

export const entryKinds = [
  "sale",
  "purchase",
  "collection",
  "payment",
  "opening-customer",
  "opening-supplier",
  "apply_advance",
  "opening_stock",
  "expense",
  "reversal",
] as const;
export type EntryKind = (typeof entryKinds)[number];
export type TransactionKind =
  | "sale"
  | "purchase"
  | "collection"
  | "payment"
  | "opening_balance"
  | "opening_stock"
  | "expense"
  | "apply_advance"
  | "reversal";
export type WirePayload = Record<
  string,
  string | boolean | Record<string, string>[]
>;
export type BillStatus = "paid" | "partial" | "unpaid" | "reversed" | "posted";
export type Activity = {
  id: string;
  kind: TransactionKind;
  business_date: string;
  posting_number: number;
  party_id: string | null;
  party_name: string | null;
  total_paise: number;
  paid_paise: number;
  original_paid_paise?: number;
  outstanding_paise: number | null;
  status: BillStatus;
  note: string | null;
  payment_method: string | null;
  expense_category: (typeof categories)[number] | null;
  cash_delta_paise: number;
  reverses_id: string | null;
  reversed_by: string | null;
};
export type LedgerBill = {
  bill_id: string;
  party_id: string;
  posting_number: number;
  business_date: string;
  outstanding_paise: number;
};
export type Balance = {
  party_id: string;
  due_paise: number;
  advance_paise: number;
};
export type Stock = { item_id: string; quantity_thousandths: number };
export type Advance = {
  source_id: string;
  party_id: string;
  business_date: string;
  posting_number: number;
  available_paise: number;
};
export type Posted = {
  id: string;
  reference: string;
  kind: TransactionKind;
  total_paise: string;
  paid_paise: string;
};
export type LineSummary = {
  item_id: string;
  item_name: string;
  unit: string;
  quantity_thousandths: string | number;
  unit_paise: string | number;
  discount_paise: string | number;
  tax_paise: string | number;
  total_paise: string | number;
  tax_mode?: "inclusive" | "exclusive";
  tax_bps?: number;
  discount_mode?: "fixed" | "percent";
  discount_value?: number | string;
};
export type Quote = {
  confirmation: string;
  party_name: string | null;
  business_date: string;
  total_paise: string;
  paid_paise: string;
  pending_paise: string;
  cash_delta_paise: string;
  advance_amount_paise: string;
  advance_delta_paise: string;
  requires_advance_confirmation: boolean;
  lines: LineSummary[];
  stock: {
    item_id: string;
    before_thousandths: string;
    before_on_date_thousandths: string;
    after_on_date_thousandths: string;
    after_thousandths: string;
  }[];
  allocations: { bill_id: string; reference: string; amount_paise: string }[];
  party_balances: {
    due_before_paise: string;
    due_after_paise: string;
    advance_before_paise: string;
    advance_after_paise: string;
  } | null;
};
export type Attempt = {
  request: string;
  payload: WirePayload;
  confirmation: string;
};
export type Submission =
  | { state: "none"; generation: string | null }
  | { state: "pending"; request: string }
  | { state: "review_required"; request: string; payload: WirePayload }
  | { state: "posted"; request: string; result: Posted };
export type StockEntry = Pick<
  Activity,
  "id" | "business_date" | "posting_number" | "kind"
> & {
  delta_thousandths: number;
  balance_thousandths: number;
  created_at?: string;
};
export type LedgerEntry = Pick<
  Activity,
  "id" | "business_date" | "posting_number" | "kind"
> & {
  due_delta_paise: number;
  advance_delta_paise: number;
  due_paise: number;
  advance_paise: number;
};
export type ShopSummary = {
  receivable_paise: string;
  payable_paise: string;
  cash_movement_paise: string;
  expense_paise: string;
  stocked_items: number;
};
export const categories = [
  "rent",
  "electricity",
  "transport",
  "salary",
  "maintenance",
  "other",
] as const;
export type EntryLine = {
  item: string;
  quantity: string;
  price: string;
  taxMode: string;
  taxRate: string;
  discountMode: string;
  discount: string;
};
export type Draft = {
  date: string;
  party: string;
  note: string;
  method: string;
  mode: "lines" | "amount";
  amount: string;
  paid: string;
  full: boolean;
  lines: EntryLine[];
  manual: boolean;
  allocations: Record<string, string>;
  source: string;
  category: string;
  original: string;
};
export const methods = ["cash", "upi", "bank", "card", "other"] as const;
export const blankLine: EntryLine = {
  item: "",
  quantity: "1",
  price: "",
  taxMode: "inclusive",
  taxRate: "0",
  discountMode: "fixed",
  discount: "0",
};

export function businessDate(today: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(today);
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value;
  return `${read("year")}-${read("month")}-${read("day")}`;
}
export function indiaDate(today = new Date()) {
  return businessDate(today, "Asia/Kolkata");
}
export function newDraft(): Draft {
  return {
    date: indiaDate(),
    party: "",
    note: "",
    method: "cash",
    mode: "lines",
    amount: "",
    paid: "0",
    full: false,
    lines: [{ ...blankLine }],
    manual: false,
    allocations: {},
    source: "",
    category: "other",
    original: "",
  };
}
export function catalogueLine(
  item: Item,
  side: "sale" | "purchase",
  quantity: string,
): EntryLine {
  return {
    item: item.id,
    quantity,
    price: String(item[`${side}_paise`] / 100),
    taxMode: item[`${side}_tax_mode`],
    taxRate: String(item[`${side}_tax_basis_points`] / 100),
    discountMode: item[`${side}_discount_mode`],
    discount: String(item[`${side}_discount`] / 100),
  };
}
function scaled(value: string, positive = false) {
  const amount = parsePaise(value);
  if (amount === null || (positive && amount === 0n) || amount > 1000000000000n)
    throw new Error("invalid amount");
  return amount.toString();
}
export function wireDraft(kind: EntryKind, draft: Draft): WirePayload {
  const opening = kind === "opening-customer" || kind === "opening-supplier";
  const payload: WirePayload = {
    kind: opening ? "opening_balance" : kind,
    business_date: draft.date,
  };
  if (!draft.date || draft.date > indiaDate()) throw new Error("invalid date");
  if (draft.note.trim()) payload.note = draft.note.trim();
  if (kind === "expense")
    return {
      ...payload,
      amount_paise: scaled(draft.amount, true),
      payment_method: draft.method,
      category: draft.category,
    };
  if (kind === "reversal") {
    if (!draft.original || !draft.note.trim())
      throw new Error("Original and reason required");
    return { ...payload, transaction_id: draft.original };
  }
  if (kind === "opening_stock") {
    const line = draft.lines[0];
    const quantity = parseQuantity(line.quantity);
    if (!line.item || !quantity || quantity > 1000000000n)
      throw new Error("Invalid stock");
    return {
      ...payload,
      lines: [
        {
          item_id: line.item,
          quantity_thousandths: quantity.toString(),
          unit_paise: scaled(line.price),
        },
      ],
    };
  }
  if (draft.party) payload.party_id = draft.party;
  if (kind !== "sale" && !draft.party) throw new Error("party required");
  if (kind === "sale" || kind === "purchase") {
    if (kind === "sale" && draft.mode === "amount")
      payload.amount_paise = scaled(draft.amount, true);
    else
      payload.lines = draft.lines.map((line) => {
        const quantity = parseQuantity(line.quantity);
        if (!line.item || !quantity || quantity > 1000000000n)
          throw new Error("invalid line");
        return {
          item_id: line.item,
          quantity_thousandths: quantity.toString(),
          unit_paise: scaled(line.price),
          tax_mode: line.taxMode,
          tax_bps: scaled(line.taxRate || "0"),
          discount_mode: line.discountMode,
          discount_value: scaled(line.discount || "0"),
        };
      });
    if (draft.full || (kind === "sale" && !draft.party))
      payload.paid_in_full = true;
    else payload.paid_paise = scaled(draft.paid);
    if (draft.method) payload.payment_method = draft.method;
  } else {
    payload.amount_paise = scaled(draft.amount, true);
    if (kind === "collection" || kind === "payment")
      payload.payment_method = draft.method;
    if (kind === "apply_advance") {
      if (!draft.source) throw new Error("advance required");
      payload.advance_source_id = draft.source;
    }
    if (!opening && draft.manual)
      payload.allocations = Object.entries(draft.allocations)
        .filter(([, amount]) => amount.trim())
        .map(([bill, amount]) => ({
          bill_id: bill,
          amount_paise: scaled(amount, true),
        }));
  }
  return payload;
}

export const periods = [
  "all",
  "today",
  "week",
  "month",
  "lastMonth",
  "custom",
] as const;
export type Period = (typeof periods)[number];
export function dateRange(period: Period, today = indiaDate()) {
  const day = new Date(today + "T00:00:00Z");
  const stamp = (value: Date) => value.toISOString().slice(0, 10);
  const startMonth = new Date(
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1),
  );
  if (period === "today") return { from: today, to: today };
  if (period === "week") {
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return { from: stamp(day), to: today };
  }
  if (period === "month") return { from: stamp(startMonth), to: today };
  if (period === "lastMonth") {
    const previous = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 1, 1),
    );
    startMonth.setUTCDate(0);
    return { from: stamp(previous), to: stamp(startMonth) };
  }
  return { from: "", to: "" };
}

export function draftFromWire(payload: WirePayload): Draft {
  const draft = newDraft();
  const input = (key: string) =>
    typeof payload[key] === "string" ? (payload[key] as string) : "";
  const rupees = (value: string) => (value ? String(Number(value) / 100) : "");
  const lines = payload.lines;
  const entries = payload.allocations;
  return {
    ...draft,
    date: input("business_date"),
    party: input("party_id"),
    note: input("note"),
    method: input("payment_method") || draft.method,
    source: input("advance_source_id"),
    original: input("transaction_id"),
    category: input("category") || draft.category,
    amount: rupees(input("amount_paise")),
    paid: rupees(input("paid_paise")) || "0",
    full: payload.paid_in_full === true,
    mode: payload.kind === "sale" && !Array.isArray(lines) ? "amount" : "lines",
    lines: Array.isArray(lines)
      ? lines.map((line) => ({
          item: line.item_id,
          quantity: String(Number(line.quantity_thousandths) / 1000),
          price: rupees(line.unit_paise),
          taxMode: line.tax_mode,
          taxRate: rupees(line.tax_bps),
          discountMode: line.discount_mode,
          discount: rupees(line.discount_value),
        }))
      : draft.lines,
    manual: Array.isArray(entries),
    allocations: Array.isArray(entries)
      ? Object.fromEntries(
          entries.map((entry) => [entry.bill_id, rupees(entry.amount_paise)]),
        )
      : {},
  };
}
